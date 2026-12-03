#!/usr/bin/env python3
# SPDX-License-Identifier: MPL-2.0
"""Build pinned Open JTalk/HTS code without distributing dictionaries or voices."""
import argparse
import gzip
import hashlib
import json
import os
from pathlib import Path
import shutil
import subprocess
import tarfile
import urllib.request

ROOT = Path(__file__).resolve().parents[1]
SOURCES = {
    'open_jtalk-1.11': {
        'url': 'https://downloads.sourceforge.net/open-jtalk/open_jtalk-1.11.tar.gz',
        'sha256': '20fdc6aeb6c757866034abc175820573db43e4284707c866fcd02c8ec18de71f',
    },
    'hts_engine_API-1.10': {
        'url': 'https://downloads.sourceforge.net/hts-engine/hts_engine_API-1.10.tar.gz',
        'sha256': 'e2132be5860d8fb4a460be766454cfd7c3e21cf67b509c48e1804feab14968f7',
    },
}
PARTS = '''text2mecab mecab2njd njd njd_set_pronunciation njd_set_digit
njd_set_accent_phrase njd_set_accent_type njd_set_unvoiced_vowel njd2jpcommon jpcommon'''.split()
CONFIG = '''HAVE_CTYPE_H HAVE_DIRENT_H HAVE_FCNTL_H HAVE_GETENV HAVE_INTTYPES_H
HAVE_MEMORY_H HAVE_OPENDIR HAVE_STDINT_H HAVE_STDLIB_H HAVE_STRINGS_H
HAVE_STRING_H HAVE_STRSTR HAVE_SYS_STAT_H HAVE_SYS_TYPES_H HAVE_UNISTD_H STDC_HEADERS'''.split()
EXPORTS = '''malloc free cs2_jtalk_open cs2_jtalk_close cs2_jtalk_refresh cs2_jtalk_voice
cs2_jtalk_synthesize cs2_jtalk_rate cs2_jtalk_pcm cs2_jtalk_samples'''.split()


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def run(command, **kwargs):
    return subprocess.run([str(x) for x in command], check=True, **kwargs)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--emsdk', type=Path, required=True)
    parser.add_argument('--output', type=Path, default=ROOT / '.local/vendor/openjtalk')
    parser.add_argument('--source-cache', type=Path)
    args = parser.parse_args()
    out = args.output.resolve()
    out.mkdir(parents=True, exist_ok=True)
    environment = run(['bash', '-c', 'source "$1/emsdk_env.sh" >/dev/null 2>&1 && env -0',
                       '_', args.emsdk.resolve()], capture_output=True).stdout
    for entry in environment.split(b'\0'):
        if b'=' in entry:
            key, value = entry.split(b'=', 1)
            os.environ[key.decode()] = value.decode()
    compiler = run(['emcc', '--version'], capture_output=True, text=True).stdout.splitlines()[0]
    if '3.1.74' not in compiler:
        raise ValueError('Expected pinned Emscripten 3.1.74')
    sources = out / '.source'
    if sources.exists():
        shutil.rmtree(sources)
    sources.mkdir()
    for name, definition in SOURCES.items():
        archive = (args.source_cache.resolve() if args.source_cache else out) / (name + '.tar.gz')
        if not archive.exists():
            with urllib.request.urlopen(definition['url'], timeout=60) as response:
                archive.write_bytes(response.read())
        if digest(archive) != definition['sha256']:
            raise ValueError('Upstream source identity differs: ' + name)
        with tarfile.open(archive) as zipped:
            # The upstream distribution also contains dictionary source. It is
            # neither needed for this backend nor part of our source artifact.
            members = [m for m in zipped.getmembers() if '/mecab-naist-jdic' not in m.name]
            zipped.extractall(sources, members=members, filter='data')
    jtalk = sources / 'open_jtalk-1.11'
    hts = sources / 'hts_engine_API-1.10'
    # HTS 1.10 inspects a glibc fpos_t field. Emscripten uses musl's opaque
    # fpos_t; standard ftell preserves the required byte-offset operation.
    misc = hts / 'lib/HTS_misc.c'
    text = misc.read_text()
    start = text.index('      fpos_t pos;', text.index('size_t HTS_ftell'))
    end = text.index('   } else if (fp->type == HTS_DATA)', start)
    misc.write_text(text[:start] + '      return (size_t) ftell((FILE *) fp->pointer);\n' + text[end:])
    (jtalk / 'mecab/config.h').write_text(
        '\n'.join('#define ' + key + ' 1' for key in CONFIG) +
        '\n#define SIZEOF_CHAR 1\n#define SIZEOF_SHORT 2\n#define SIZEOF_INT 4\n'
        '#define SIZEOF_LONG 4\n#define SIZEOF_LONG_LONG 8\n#define SIZEOF_SIZE_T 4\n')
    wrapper = ROOT / 'third_party/openjtalk/native-jtalk.c'
    includes = [jtalk / p for p in PARTS] + [jtalk / 'mecab/src', jtalk / 'mecab', hts / 'include']
    flags = ['-O2', '-ffp-contract=off', '-Wno-deprecated-register', '-Wno-string-plus-int',
             '-DASCII_HEADER', '-DCHARSET_SHIFT_JIS', '-DHAVE_CONFIG_H', '-DDIC_VERSION=102',
             '-DMECAB_DEFAULT_RC="dummy"', '-DMECAB_DEFAULT_CHARSET="SHIFT-JIS"',
             '-DPACKAGE="open_jtalk"', '-DVERSION="1.11"', '-DAUDIO_PLAY_NONE',
             '-ffile-prefix-map=' + str(sources) + '=upstream',
             '-ffile-prefix-map=' + str(ROOT) + '=catsystem2-web']
    for include in includes:
        flags += ['-I', include]
    files = [wrapper]
    for part in PARTS:
        files += sorted((jtalk / part).glob('*.c'))
    files += sorted((hts / 'lib').glob('*.c'))
    files += [p for p in sorted((jtalk / 'mecab/src').glob('*.cpp')) if p.name != 'mecab-dict-index.cpp']
    objects = out / '.objects'
    objects.mkdir(exist_ok=True)
    compiled = []
    for index, source in enumerate(files):
        obj = objects / (str(index) + '.o')
        cpp = source.suffix == '.cpp'
        run(['em++' if cpp else 'emcc', *(['-std=c++14'] if cpp else []),
             *flags, '-c', source, '-o', obj])
        compiled.append(obj)
    run(['em++', '-O2', *compiled, '-sMODULARIZE=1', '-sEXPORT_ES6=1',
         '-sENVIRONMENT=web,worker,node', '-sALLOW_MEMORY_GROWTH=1',
         '-sSTACK_SIZE=4194304', '-sINITIAL_MEMORY=33554432', '-sMAXIMUM_MEMORY=536870912',
         '-sFORCE_FILESYSTEM=1', '-sDYNAMIC_EXECUTION=0',
         '-sEXPORTED_FUNCTIONS=' + json.dumps(['_' + name for name in EXPORTS]),
         '-sEXPORTED_RUNTIME_METHODS=["FS"]', '-o', out / 'native_openjtalk.mjs'])
    license_path = out / 'OPENJTALK-LICENSE.txt'
    license_path.write_text('\n\n'.join(
        title + '\n\n' + path.read_text() for title, path in [
            ('Open JTalk 1.11', jtalk / 'COPYING'),
            ('Bundled MeCab', jtalk / 'mecab/COPYING'),
            ('HTS Engine API 1.10', hts / 'COPYING')]))
    bundle = 'openjtalk-source.tar.gz'
    with (out / bundle).open('wb') as raw:
        with gzip.GzipFile(fileobj=raw, mode='wb', mtime=0, filename='') as compressed:
            with tarfile.open(fileobj=compressed, mode='w|') as bundled:
                paths = [(p, 'upstream/' + str(p.relative_to(sources))) for p in sorted(sources.rglob('*')) if p.is_file()]
                paths += [(wrapper, 'catsystem2-web/third_party/openjtalk/native-jtalk.c'),
                          (Path(__file__), 'catsystem2-web/scripts/prepare-native-openjtalk.py')]
                for path, name in paths:
                    if any(part in name for part in ('mecab-naist-jdic', '.htsvoice', '.dic')):
                        raise ValueError('Dictionary or model leaked into source bundle')
                    info = bundled.gettarinfo(str(path), name)
                    info.uid = info.gid = info.mtime = 0
                    info.uname = info.gname = ''
                    with path.open('rb') as content:
                        bundled.addfile(info, content)
    artifacts = ['native_openjtalk.mjs', 'native_openjtalk.wasm', 'OPENJTALK-LICENSE.txt', bundle]
    manifest = {'inputs': {'sources': SOURCES, 'emscripten': '3.1.74',
                           'wrapperSHA256': digest(wrapper), 'prepareScriptSHA256': digest(Path(__file__))},
                'license': 'BSD-3-Clause', 'charset': 'SHIFT-JIS',
                'artifacts': {name: {'sha256': digest(out / name), 'bytes': (out / name).stat().st_size} for name in artifacts}}
    (out / 'openjtalk-manifest.json').write_text(json.dumps(manifest, indent=2) + '\n')
    print(json.dumps(manifest))


if __name__ == '__main__':
    main()
