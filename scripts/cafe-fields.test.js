import test from 'node:test';
import assert from 'node:assert/strict';
import { inferTime, inferVenue } from '../lib/cafe-fields.js';
import { parseTitlePost, PUBLIC_BOARDS } from '../lib/public-cafe-collector.js';
import { eventStartLabel, eventTimeLabel, isUpcoming } from '../public/ui-events.js';

const times = [
  ['[경기광주, 용인, 성남] Team Real 12/03 (목요일) 20:00 게스트 모집합니다!', '20:00', ''],
  ['[인천 고잔동] 오늘 12월3일 21시30분 게스트 모집', '21:30', ''],
  ['서울 공존 12월4일 20시40분 22시40분 게스트 구인', '20:40', '22:40'],
  ['상암체육관 12월 3일 19:00(1부)/21:15(2부) 게스트 모집', '19:00', ''],
  ['12/4 19시21시 게스트 모집', '19:00', '21:00'],
  ['12/4 저녁 7시 반부터 9시 반까지', '19:30', '21:30'],
  ['12/4 오후 7:00~9:00', '19:00', '21:00'],
  ['12/4 오전9-12시', '09:00', '12:00'],
  ['12/4 오전11시~1시', '11:00', '13:00'],
  ['12/4 밤11시~1시', '23:00', '01:00'],
  ['12/4 오후12:30-오후3:00', '12:30', '15:00'],
  ['12/4 21시30분~00시', '21:30', '00:00'],
  ['12/4 21:40-24:00', '21:40', '00:00'],
  ['12/4 19;30~21;30', '19:30', '21:30'],
  ['12/4 19.30~21.30', '19:30', '21:30'],
  ['12/4 오전 9.30~11.30', '09:30', '11:30'],
  ['12/4 １９：００～２１：００', '19:00', '21:00'],
  ['12/4 1900-2130', '19:00', '21:30'],
  ['2026-12-04 19~21시', '19:00', '21:00'],
  ['12-04(금) 19~21시', '19:00', '21:00'],
  ['12/4 00:00~02:00', '00:00', '02:00'],
];
for (const [title, startTime, endTime] of times) test(`time: ${title}`, () => {
  assert.deepEqual(inferTime(title), {startTime,endTime});
});
for (const title of ['12.05.토요일 오전 게스트 모집', '12/5 3-4명 모집', '12월 5일', '2026-12-05 게스트 모집', '12/5 010-1234-5678', '12/5 19:75~21:00', '12/5 25시~27시', '12/5 24:30~26:00', '12/5 1975-2100']) {
  test(`not a valid time: ${title}`, () => assert.equal(inferTime(title),null));
}

const venues = [
  ['[강남구]12월4일 금요일 20~22시 강남스포츠문화센터 게스트모십니다.', '강남스포츠문화센터'],
  ['(경기 광주/성남) 12월4일 19:00~21:00 게스트모집 신현생활문화센터 1층', '신현생활문화센터 1층'],
  ['[강남구] 12/6 09:00-11:00 팀 ktbt에서 강남구민체육관 게스트 초청합니다', '강남구민체육관'],
  ['12월4일 19시~21시30분 헤라클레스에서 초청합니다.(덕은한강중학교 2층 체육관)', '덕은한강중학교 2층 체육관'],
  ['팀 리카온에서 12월5일 13-15시 한성대학교 낙산관에 초청합니다', '한성대학교 낙산관'],
  ['12/3 20시~22시 수서청소년센터 게스트 구인', '수서청소년센터'],
  ['[중구] 12/3 20:00~21:30 약수역 중구청소년수련관 게스트 모집', '약수역 중구청소년수련관'],
  ['12월3일 오후8시~10시 KTF 하남종합운동장 다목적체육관 게스트 모집', '하남종합운동장 다목적체육관'],
  ['잠실 YMCA 12/3 20:30~22:30 게스트 모집', '잠실 YMCA'],
  ['(동대문구 토모짐) 12/6 오전8~10시 게스트 모집', '동대문구 토모짐'],
  ['[서울] 12월6일 경기고등학교 12~14시 게스트 모집', '경기고등학교'],
  ['12/5 20시 강남 스포츠센터 게스트 모집', '강남 스포츠센터'],
  ['12/4 19:00~21:20 석계역 인근 체육관 게스트 모집', '석계역 인근 체육관'],
  ['12/5 오후8시~10시 고양 국제 YMCA 게스트 모집', '고양 국제 YMCA'],
  ['[남양주] 다산 컨퍼런스장12/5 10~13시 게스트 모집', '다산 컨퍼런스장'],
];
for (const [title, venue] of venues) test(`venue: ${title}`, () => assert.equal(inferVenue(title, '잠실'),venue));
for (const title of ['12/5 팀 Real 게스트 모집', '12/5 팀센터에서 모집', '12/5 체육관 대관', '12/5 센터 포지션 모집']) {
  // Team names and unnamed facilities are not reliable venue information.
  test(`unknown venue: ${title}`, () => assert.equal(inferVenue(title,'용인'),'용인 장소 미정'));
}

test('public title parser and UI retain start-only times without inventing midnight endings', () => {
  const event = parseTitlePost({title:'12/4 20:00 신현생활문화센터 게스트 모집',url:'https://m.cafe.daum.net/dongarry/Dilr/123'},PUBLIC_BOARDS[0],new Date('2026-12-03T01:00:00Z'));
  assert.equal(event.startTime,'20:00'); assert.equal(event.endTime,'');
  assert.equal(event.venue,'신현생활문화센터');
  assert.equal(eventStartLabel(event),'20:00');
  assert.equal(eventTimeLabel(event),'20:00 시작 · 종료 시간 미정');
  assert.equal(isUpcoming(event,new Date('2026-12-04T10:00:00Z')),true);
  assert.equal(eventStartLabel({startTime:'00:00',endTime:'02:00'}),'00:00');
  assert.equal(eventTimeLabel({startTime:'00:00',endTime:'00:00'}),'시간 확인 필요');
});
