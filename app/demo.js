// 40 есік — демо-класс для жюри: тестовые карточки и «одноклассники», всё в памяти телефона.
import { LocalApi, uuid } from './local.js';
import { DEMO_SCHOOL } from './i18n.js';

const KEY = 'demo_state_v2'; // v2: демо-классы 11 «А» и 11 «Б»; старое состояние с 9 классами пересоздаётся

const CARDS = [
  // класс 11 «А»
  ['A', { sphere: 'industry', profession: 'process_engineer', edu: 'university', institution: 'aru_zhubanov', work_place: 'city', employer: 'large', income: 'i4', offers: ['talk', 'visit', 'task'] }],
  ['A', { sphere: 'health', profession: 'nurse', edu: 'college', institution: 'col_medical', work_place: 'city', employer: 'school_hospital', income: 'i2', offers: ['talk', 'visit'] }],
  ['A', { sphere: 'mining', profession: 'oil_operator', edu: 'college', institution: 'col_kandyagash', work_place: 'region', employer: 'large', income: 'i4', offers: ['talk', 'visit'] }],
  ['A', { sphere: 'education', profession: 'school_teacher', edu: 'university', institution: 'aru_zhubanov', work_place: 'city', employer: 'school_hospital', income: 'i2', offers: ['talk', 'task'] }],
  ['A', { sphere: 'business', profession: 'cafe_owner', edu: 'courses', work_place: 'city', employer: 'own', offers: ['talk', 'visit'] }],
  ['A', { sphere: 'transport', profession: 'auto_mechanic', edu: 'college', institution: 'col_road', work_place: 'city', employer: 'small', income: 'i2', offers: ['talk', 'visit', 'task'] }],
  ['A', { sphere: 'industry', profession: 'welder', edu: 'college', institution: 'col_polytech', work_place: 'region', employer: 'large', income: 'i3', offers: ['talk', 'visit', 'task'] }],
  ['A', { sphere: 'finance', profession: 'accountant', edu: 'college_university', institution: 'baishev', work_place: 'city', employer: 'small', income: 'i3', offers: ['talk', 'task'] }],
  ['A', { sphere: 'state', profession: 'firefighter', edu: 'college', institution: 'col_kz_other', studied_away: true, returned: true, work_place: 'city', employer: 'state', income: 'i2', offers: ['talk', 'visit'] }],
  ['A', { sphere: 'industry', profession: 'metallurgist', edu: 'university', institution: 'univ_kz_other', studied_away: true, returned: true, work_place: 'city', employer: 'large', income: 'i4', offers: ['talk', 'visit'] }],
  // 11 «Б» той же школы: карточки открыты всей школе или городу
  ['B', { sphere: 'it', profession: 'developer', edu: 'university', institution: 'univ_kz_other', studied_away: true, returned: true, work_place: 'remote', employer: 'small', income: 'i5', offers: ['talk', 'task'], visibility: 'school' }],
  ['B', { sphere: 'construction', profession: 'architect', edu: 'university', institution: 'univ_kz_other', studied_away: true, returned: true, work_place: 'city', employer: 'small', income: 'i3', offers: ['talk', 'task'], visibility: 'city' }],
  ['B', { sphere: 'industry', profession: 'electrician', edu: 'college', institution: 'col_industrial_prof', work_place: 'city', employer: 'large', income: 'i3', offers: ['talk', 'task'], visibility: 'school' }],
  ['B', { sphere: 'industry', profession: 'quality_engineer', edu: 'university', institution: 'baishev', work_place: 'city', employer: 'large', income: 'i3', offers: ['talk'], visibility: 'school' }],
  ['B', { sphere: 'agro', profession: 'veterinarian', edu: 'university', institution: 'univ_kz_other', studied_away: true, returned: true, work_place: 'region', employer: 'state', income: 'i2', offers: ['talk'], visibility: 'city' }],
  ['B', { sphere: 'health', profession: 'paramedic', edu: 'college', institution: 'col_medical', work_place: 'city', employer: 'school_hospital', income: 'i2', offers: ['talk', 'visit'], visibility: 'city' }],
];

async function seed(lang) {
  const api = new LocalApi();
  const school = DEMO_SCHOOL[lang] || DEMO_SCHOOL.ru;
  const A = await api.call('create_class', { p_school: school, p_grade: 11, p_letter: 'А', p_lang: lang, p_students: 26 });
  const B = await api.call('create_class', { p_school: school, p_grade: 11, p_letter: 'Б', p_lang: lang, p_students: 24 });
  const cls = { A, B };
  const cards = {};
  for (const [c, card] of CARDS) {
    const k = await api.call('create_card', { p_parent_token: cls[c].parent_token, p_card: { visibility: 'class', ...card }, p_consent: true });
    await api.call('teacher_card', { p_token: cls[c].teacher_token, p_card_id: k.card_id, p_action: 'approve' });
    cards[k.card_id] = k.edit_token;
  }
  const classmates = [uuid(), uuid(), uuid(), uuid()];
  // интерес к первой карточке уже есть: двое одноклассников запросили разговор
  const first = Object.keys(cards)[0];
  for (const d of classmates.slice(0, 2)) {
    await api.call('request_meeting', { p_code: A.code, p_device: d, p_card_id: first, p_format: 'talk' });
  }
  api.meta = {
    code: A.code, teacher: A.teacher_token, parent: A.parent_token, psych: A.psych_token,
    cards, classmates, lastCard: null,
  };
  return api;
}

function persist(api) {
  let timer = null;
  api.onChange = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      try { localStorage.setItem(KEY, JSON.stringify({ state: api.s, meta: api.meta })); } catch {}
    }, 50);
  };
  api.onChange();
  return api;
}

export async function loadDemo(lang) {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY));
    if (saved && saved.state && saved.meta) {
      const api = new LocalApi({ state: saved.state });
      api.meta = saved.meta;
      return persist(api);
    }
  } catch {}
  return persist(await seed(lang));
}

export async function resetDemo(lang) {
  try { localStorage.removeItem(KEY); } catch {}
  return persist(await seed(lang));
}

// «одноклассники» добирают запросы до кворума, чтобы жюри прошло сценарий в одиночку
export async function classmatesJoin(api, cardId, format) {
  let added = 0;
  for (const d of api.meta.classmates) {
    const r = await api.call('request_meeting', { p_code: api.meta.code, p_device: d, p_card_id: cardId, p_format: format });
    if (r.ok && !r.already) added++;
    if ((r.pending ?? 3) >= 3 || r.meeting_id) break;
  }
  return added;
}
