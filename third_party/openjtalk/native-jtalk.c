/* SPDX-License-Identifier: MPL-2.0 */
/* Authored boundary around pinned Open JTalk/HTS sources. No game assets. */
#include <stdlib.h>
#include <stdint.h>
#include <string.h>
#include "mecab.h"
#include "njd.h"
#include "jpcommon.h"
#include "HTS_engine.h"
#include "text2mecab.h"
#include "mecab2njd.h"
#include "njd_set_pronunciation.h"
#include "njd_set_digit.h"
#include "njd_set_accent_phrase.h"
#include "njd_set_accent_type.h"
#include "njd_set_unvoiced_vowel.h"
#include "njd2jpcommon.h"
typedef struct {
  Mecab mecab; NJD njd; JPCommon jpcommon; HTS_Engine engine;
  int16_t *pcm; size_t count;
} CS2JTalk;
void cs2_jtalk_refresh(CS2JTalk *s) {
  HTS_Engine_refresh(&s->engine); JPCommon_refresh(&s->jpcommon);
  NJD_refresh(&s->njd); Mecab_refresh(&s->mecab);
  free(s->pcm); s->pcm=NULL; s->count=0;
}
void cs2_jtalk_close(CS2JTalk *s) {
  if(!s) return;
  cs2_jtalk_refresh(s); HTS_Engine_clear(&s->engine);
  JPCommon_clear(&s->jpcommon); NJD_clear(&s->njd); Mecab_clear(&s->mecab); free(s);
}
CS2JTalk *cs2_jtalk_open(const char *dictionary) {
  CS2JTalk *s=(CS2JTalk*)calloc(1,sizeof(CS2JTalk));
  if(!s)return NULL;
  Mecab_initialize(&s->mecab);NJD_initialize(&s->njd);JPCommon_initialize(&s->jpcommon);HTS_Engine_initialize(&s->engine);
  if(!Mecab_load(&s->mecab,dictionary)){cs2_jtalk_close(s);return NULL;}
  return s;
}
int cs2_jtalk_voice(CS2JTalk *s,const char *path) {
  cs2_jtalk_refresh(s); HTS_Engine_clear(&s->engine);HTS_Engine_initialize(&s->engine);
  char *voice=(char*)path;
  return HTS_Engine_load(&s->engine,&voice,1) && strcmp(HTS_Engine_get_fullcontext_label_format(&s->engine),"HTS_TTS_JPN")==0;
}
int cs2_jtalk_synthesize(CS2JTalk *s,const char *text,double speed,double pitch,double volume) {
  cs2_jtalk_refresh(s);
  char *input=(char*)malloc(strlen(text)*3+8);
  if(!input)return -2;
  HTS_Engine_set_speed(&s->engine,speed);HTS_Engine_add_half_tone(&s->engine,pitch);HTS_Engine_set_volume(&s->engine,volume);
  text2mecab(input,text); Mecab_analysis(&s->mecab,input);
  mecab2njd(&s->njd,Mecab_get_feature(&s->mecab),Mecab_get_size(&s->mecab));
  njd_set_pronunciation(&s->njd);njd_set_digit(&s->njd);njd_set_accent_phrase(&s->njd);njd_set_accent_type(&s->njd);njd_set_unvoiced_vowel(&s->njd);
  njd2jpcommon(&s->jpcommon,&s->njd);JPCommon_make_label(&s->jpcommon);free(input);
  if(JPCommon_get_label_size(&s->jpcommon)<=2)return 0;
  if(!HTS_Engine_synthesize_from_strings(&s->engine,JPCommon_get_label_feature(&s->jpcommon),JPCommon_get_label_size(&s->jpcommon)))return -1;
  size_t count=HTS_Engine_get_nsamples(&s->engine);
  if(!count)return 0;
  if(count>SIZE_MAX/sizeof(int16_t))return -2;
  s->pcm=(int16_t*)malloc(count*sizeof(int16_t));if(!s->pcm)return -2;
  s->count=count;
  for(size_t n=0;n<s->count;n++){double x=HTS_Engine_get_generated_speech(&s->engine,n);s->pcm[n]=x>32767.0?32767:x< -32768.0?-32768:(int16_t)x;}
  return 1;
}
size_t cs2_jtalk_samples(CS2JTalk *s){return s->count;}
size_t cs2_jtalk_rate(CS2JTalk *s){return HTS_Engine_get_sampling_frequency(&s->engine);}
int16_t *cs2_jtalk_pcm(CS2JTalk *s){return s->pcm;}
