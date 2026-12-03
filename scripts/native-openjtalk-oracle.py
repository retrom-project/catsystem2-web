#!/usr/bin/env python3
# SPDX-License-Identifier: MPL-2.0
"""Read original OpenJTalk PCM through the game's actual streaming ABI under Wine."""
import argparse
import hashlib
import json
import os
from pathlib import Path
import struct
import subprocess

DLL_SHA256 = '37e6a76238b00230690c82c86e7ae8537234f9ec452fcac65f94cf66ac066c27'
WINE_IMAGE = 'retrom-diagnostic-wine:8-debian12'
WINE_ID = 'sha256:81080f23de3472eb80c335daad91f187fdd1d78e678a0a630fee90677d3359a8'


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def run(args, **kwargs):
    return subprocess.run([str(x) for x in args], check=True, capture_output=True, timeout=90, **kwargs)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    for name in ('dll', 'dictionary', 'voice', 'emsdk', 'output'):
        parser.add_argument('--' + name, type=Path, required=True)
    parser.add_argument('--text', required=True)
    parser.add_argument('--speed', type=float, default=1)
    parser.add_argument('--pitch', type=float, default=0)
    parser.add_argument('--volume', type=float, default=0)
    parser.add_argument('--control-word', type=lambda s: int(s, 0), default=0)
    parser.add_argument('--offset', type=int, default=0)
    parser.add_argument('--count', type=int, default=0xffffffff)
    args = parser.parse_args()
    if digest(args.dll) != DLL_SHA256:
        raise ValueError('Original DLL identity differs')
    if run(['docker', 'image', 'inspect', WINE_IMAGE, '--format', '{{.Id}}']).stdout.decode().strip() != WINE_ID:
        raise ValueError('Diagnostic Wine host identity differs')
    output = args.output.resolve()
    output.mkdir(parents=True, exist_ok=True)
    source = Path(__file__).with_suffix('.cpp').resolve()
    compiler = args.emsdk.resolve() / 'upstream/bin'
    (output / 'kernel32.def').write_text('LIBRARY KERNEL32.dll\nEXPORTS\nLoadLibraryA\nGetProcAddress\nReadFile\nWriteFile\nGetStdHandle\nGetLastError\nExitProcess\n')
    run([compiler / 'lld', '-flavor', 'link', '/lib', f'/def:{output / "kernel32.def"}', '/machine:x86', f'/out:{output / "kernel32.lib"}'])
    run([compiler / 'clang++', '--target=i686-pc-windows-msvc', '-O1', '-fno-stack-protector', '-fno-exceptions', '-fno-rtti', '-fno-builtin', '-c', source, '-o', output / 'oracle.obj'])
    run([compiler / 'lld', '-flavor', 'link', '/entry:start', '/subsystem:console', '/nodefaultlib', '/machine:x86', f'/out:{output / "oracle.exe"}', output / 'oracle.obj', output / 'kernel32.lib'])
    text = args.text.encode('cp932', errors='replace')
    inputs = struct.pack('<3d4I', args.speed, args.pitch, args.volume, args.control_word, len(text), args.offset, args.count) + text
    container = f'catsystem2-jtalk-oracle-{os.getpid()}'
    try:
        result = run(['docker', 'run', '-i', '--init', '--rm', '--name', container, '--network', 'none', '--user', f'{os.getuid()}:{os.getgid()}', '-e', 'WINEPREFIX=/work/wine-prefix', '-e', 'WINEARCH=win32', '-e', 'WINEDEBUG=-all', '-v', f'{output}:/work', '-v', f'{args.dictionary.resolve()}:/dict:ro', '-v', f'{args.voice.resolve()}:/voice.htsvoice:ro', '-v', f'{args.dll.resolve()}:/source/OpenJTalk.dll:ro', WINE_IMAGE, 'xvfb-run', '-a', 'wine', 'Z:\\work\\oracle.exe'], input=inputs)
    finally:
        subprocess.run(['docker', 'stop', '--timeout', '1', container], capture_output=True)
    (output / 'stderr.log').write_bytes(result.stderr)
    if len(result.stdout) < 24:
        raise ValueError('Original PCM probe returned no format/payload')
    synthesized, size, samples, actual, word, sse = struct.unpack('<6I', result.stdout[:24])
    header, pcm = (result.stdout[24:68], result.stdout[68:]) if synthesized else (b'', b'')
    if len(pcm) != actual * 2 or (synthesized and (size != samples * 2 + 44 or header[:4] != b'RIFF')):
        raise ValueError('Original stream result is incomplete')
    (output / 'pcm.bin').write_bytes(pcm)
    (output / 'wave-format.bin').write_bytes(header)
    report = {'dllSHA256': DLL_SHA256, 'harnessSHA256': digest(source), 'wine': WINE_ID,
              'voiceSHA256': digest(args.voice),
              'dictionary': {name: digest(args.dictionary / name) for name in ['char.bin', 'matrix.bin', 'sys.dic', 'unk.dic']},
              'text': args.text, 'parameters': {'speed': args.speed, 'pitch': args.pitch, 'volume': args.volume},
              'request': {'offset': args.offset, 'count': args.count},
              'synthesized': bool(synthesized), 'totalSamples': samples, 'samples': actual, 'sampleRate': struct.unpack('<I', header[24:28])[0] if header else None,
              'channels': struct.unpack('<H', header[22:24])[0] if header else None, 'bitsPerSample': struct.unpack('<H', header[34:36])[0] if header else None,
              'controlWord': word, 'mxcsr': sse, 'pcmSHA256': hashlib.sha256(pcm).hexdigest()}
    (output / 'report.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
    print(json.dumps(report, ensure_ascii=False))


if __name__ == '__main__':
    main()
