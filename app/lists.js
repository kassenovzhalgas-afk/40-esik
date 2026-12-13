// 40 есік — справочники на двух языках.
// База принимает только коды из этих списков (tools/gen-dict.mjs → db/dict.sql),
// поэтому в карточку нельзя вписать имя, телефон или адрес.
// Названия колледжей и вузов Актобе сверены с 2ГИС 13.12.2026; казахские формы проверяет носитель языка.

// bns — раздел ОКЭД, по которому БНС публикует среднюю зарплату (для блока «Остаться или уехать»)
export const SPHERES = [
  { id: 'mining', bns: 'B', kz: 'Мұнай, газ және кен', ru: 'Нефть, газ и горное дело' },
  { id: 'industry', bns: 'C', kz: 'Өндіріс және металлургия', ru: 'Производство и металлургия' },
  { id: 'energy', bns: 'D', kz: 'Энергетика және коммуналдық қызмет', ru: 'Энергетика и коммунальные службы' },
  { id: 'construction', bns: 'F', kz: 'Құрылыс және сәулет', ru: 'Строительство и архитектура' },
  { id: 'transport', bns: 'H', kz: 'Көлік және логистика', ru: 'Транспорт и логистика' },
  { id: 'it', bns: 'J', kz: 'IT және байланыс', ru: 'IT и связь' },
  { id: 'finance', bns: 'K', kz: 'Қаржы және банк', ru: 'Финансы и банки' },
  { id: 'health', bns: 'Q', kz: 'Медицина', ru: 'Медицина' },
  { id: 'education', bns: 'P', kz: 'Білім беру', ru: 'Образование' },
  { id: 'state', bns: 'O', kz: 'Мемлекеттік қызмет және қауіпсіздік', ru: 'Госслужба и безопасность' },
  { id: 'professional', bns: 'M', kz: 'Құқық, ғылым және инженерлік қызмет', ru: 'Право, наука и инженерные услуги' },
  { id: 'trade', bns: 'G', kz: 'Сауда', ru: 'Торговля' },
  { id: 'service', bns: 'I', kz: 'Сервис, тамақтану және туризм', ru: 'Сервис, общепит и туризм' },
  { id: 'agro', bns: 'A', kz: 'Ауыл шаруашылығы және ветеринария', ru: 'Сельское хозяйство и ветеринария' },
  { id: 'creative', bns: 'R', kz: 'Өнер, спорт және медиа', ru: 'Искусство, спорт и медиа' },
  { id: 'business', bns: null, kz: 'Өз ісім', ru: 'Своё дело' },
];

export const PROFESSIONS = [
  // Нефть, газ и горное дело
  { id: 'oil_engineer', s: 'mining', kz: 'Мұнай-газ инженері', ru: 'Инженер нефтегазового дела' },
  { id: 'drilling_master', s: 'mining', kz: 'Бұрғылау шебері', ru: 'Мастер по бурению' },
  { id: 'oil_operator', s: 'mining', kz: 'Мұнай өндіру операторы', ru: 'Оператор по добыче нефти и газа' },
  { id: 'geologist', s: 'mining', kz: 'Геолог', ru: 'Геолог' },
  { id: 'mining_engineer', s: 'mining', kz: 'Тау-кен инженері', ru: 'Горный инженер' },
  { id: 'mine_operator', s: 'mining', kz: 'Карьер техникасының машинисі', ru: 'Машинист карьерной техники' },
  { id: 'hse_engineer', s: 'mining', kz: 'Еңбек қауіпсіздігі инженері', ru: 'Инженер по охране труда' },
  // Производство и металлургия
  { id: 'process_engineer', s: 'industry', kz: 'Инженер-технолог', ru: 'Инженер-технолог' },
  { id: 'metallurgist', s: 'industry', kz: 'Металлург', ru: 'Металлург' },
  { id: 'mechanic', s: 'industry', kz: 'Механик', ru: 'Механик' },
  { id: 'welder', s: 'industry', kz: 'Дәнекерлеуші', ru: 'Сварщик' },
  { id: 'electrician', s: 'industry', kz: 'Электромонтер', ru: 'Электромонтёр' },
  { id: 'automation_engineer', s: 'industry', kz: 'Автоматтандыру инженері', ru: 'Инженер по автоматизации' },
  { id: 'lab_chemist', s: 'industry', kz: 'Зертхана химигі', ru: 'Химик-лаборант' },
  { id: 'quality_engineer', s: 'industry', kz: 'Сапа жөніндегі инженер', ru: 'Инженер по качеству' },
  // Энергетика и коммунальные службы
  { id: 'power_engineer', s: 'energy', kz: 'Энергетик-инженер', ru: 'Инженер-энергетик' },
  { id: 'grid_electrician', s: 'energy', kz: 'Электр желілерінің электромонтері', ru: 'Электромонтёр сетей' },
  { id: 'heat_engineer', s: 'energy', kz: 'Жылу энергетигі', ru: 'Теплоэнергетик' },
  { id: 'water_engineer', s: 'energy', kz: 'Сумен жабдықтау инженері', ru: 'Инженер водоснабжения' },
  // Строительство и архитектура
  { id: 'civil_engineer', s: 'construction', kz: 'Құрылыс инженері', ru: 'Инженер-строитель' },
  { id: 'architect', s: 'construction', kz: 'Сәулетші', ru: 'Архитектор' },
  { id: 'estimator', s: 'construction', kz: 'Сметашы', ru: 'Сметчик' },
  { id: 'site_foreman', s: 'construction', kz: 'Құрылыс прорабы', ru: 'Прораб' },
  { id: 'surveyor', s: 'construction', kz: 'Геодезист', ru: 'Геодезист' },
  { id: 'interior_designer', s: 'construction', kz: 'Интерьер дизайнері', ru: 'Дизайнер интерьера' },
  { id: 'finisher', s: 'construction', kz: 'Әрлеу шебері', ru: 'Мастер отделочных работ' },
  // Транспорт и логистика
  { id: 'logistician', s: 'transport', kz: 'Логист', ru: 'Логист' },
  { id: 'truck_driver', s: 'transport', kz: 'Жүк көлігінің жүргізушісі', ru: 'Водитель грузовика' },
  { id: 'railway_worker', s: 'transport', kz: 'Теміржолшы', ru: 'Железнодорожник' },
  { id: 'auto_mechanic', s: 'transport', kz: 'Автослесарь', ru: 'Автослесарь' },
  { id: 'pilot', s: 'transport', kz: 'Ұшқыш', ru: 'Пилот' },
  { id: 'dispatcher', s: 'transport', kz: 'Диспетчер', ru: 'Диспетчер' },
  // IT и связь
  { id: 'developer', s: 'it', kz: 'Бағдарламашы', ru: 'Программист' },
  { id: 'sysadmin', s: 'it', kz: 'Жүйелік әкімші', ru: 'Системный администратор' },
  { id: 'data_analyst', s: 'it', kz: 'Деректер талдаушысы', ru: 'Аналитик данных' },
  { id: 'designer_ux', s: 'it', kz: 'Веб және UX дизайнер', ru: 'Веб- и UX-дизайнер' },
  { id: 'telecom_engineer', s: 'it', kz: 'Байланыс инженері', ru: 'Инженер связи' },
  { id: 'qa_tester', s: 'it', kz: 'Тестілеуші', ru: 'Тестировщик' },
  // Финансы и банки
  { id: 'accountant', s: 'finance', kz: 'Бухгалтер', ru: 'Бухгалтер' },
  { id: 'economist', s: 'finance', kz: 'Экономист', ru: 'Экономист' },
  { id: 'bank_specialist', s: 'finance', kz: 'Банк маманы', ru: 'Специалист банка' },
  { id: 'auditor', s: 'finance', kz: 'Аудитор', ru: 'Аудитор' },
  { id: 'insurance_agent', s: 'finance', kz: 'Сақтандыру маманы', ru: 'Специалист по страхованию' },
  // Медицина
  { id: 'doctor_therapist', s: 'health', kz: 'Терапевт дәрігер', ru: 'Врач-терапевт' },
  { id: 'surgeon', s: 'health', kz: 'Хирург', ru: 'Хирург' },
  { id: 'pediatrician', s: 'health', kz: 'Балалар дәрігері', ru: 'Педиатр' },
  { id: 'dentist', s: 'health', kz: 'Стоматолог', ru: 'Стоматолог' },
  { id: 'nurse', s: 'health', kz: 'Мейірбике', ru: 'Медсестра или медбрат' },
  { id: 'pharmacist', s: 'health', kz: 'Фармацевт', ru: 'Фармацевт' },
  { id: 'paramedic', s: 'health', kz: 'Жедел жәрдем фельдшері', ru: 'Фельдшер скорой помощи' },
  { id: 'lab_doctor', s: 'health', kz: 'Зертхана дәрігері', ru: 'Врач-лаборант' },
  // Образование
  { id: 'school_teacher', s: 'education', kz: 'Мектеп мұғалімі', ru: 'Учитель' },
  { id: 'kindergarten_teacher', s: 'education', kz: 'Тәрбиеші', ru: 'Воспитатель' },
  { id: 'lecturer', s: 'education', kz: 'ЖОО оқытушысы', ru: 'Преподаватель вуза или колледжа' },
  { id: 'psychologist', s: 'education', kz: 'Психолог', ru: 'Психолог' },
  { id: 'coach_teacher', s: 'education', kz: 'Қосымша білім беру педагогі', ru: 'Педагог доп. образования' },
  // Госслужба и безопасность
  { id: 'civil_servant', s: 'state', kz: 'Мемлекеттік қызметші', ru: 'Госслужащий' },
  { id: 'police_officer', s: 'state', kz: 'Полиция қызметкері', ru: 'Сотрудник полиции' },
  { id: 'firefighter', s: 'state', kz: 'Құтқарушы-өрт сөндіруші', ru: 'Спасатель-пожарный' },
  { id: 'military', s: 'state', kz: 'Әскери қызметші', ru: 'Военнослужащий' },
  { id: 'customs_officer', s: 'state', kz: 'Кеден қызметкері', ru: 'Сотрудник таможни' },
  // Право, наука и инженерные услуги
  { id: 'lawyer', s: 'professional', kz: 'Заңгер', ru: 'Юрист' },
  { id: 'notary', s: 'professional', kz: 'Нотариус', ru: 'Нотариус' },
  { id: 'researcher', s: 'professional', kz: 'Ғылыми қызметкер', ru: 'Научный сотрудник' },
  { id: 'ecologist', s: 'professional', kz: 'Эколог', ru: 'Эколог' },
  { id: 'design_engineer', s: 'professional', kz: 'Жобалаушы инженер', ru: 'Инженер-проектировщик' },
  { id: 'translator', s: 'professional', kz: 'Аудармашы', ru: 'Переводчик' },
  { id: 'marketer', s: 'professional', kz: 'Маркетолог', ru: 'Маркетолог' },
  { id: 'hr_specialist', s: 'professional', kz: 'Кадр жөніндегі маман', ru: 'HR-специалист' },
  // Торговля
  { id: 'sales_manager', s: 'trade', kz: 'Сату менеджері', ru: 'Менеджер по продажам' },
  { id: 'shop_manager', s: 'trade', kz: 'Дүкен меңгерушісі', ru: 'Управляющий магазином' },
  { id: 'merchandiser', s: 'trade', kz: 'Тауартанушы', ru: 'Товаровед' },
  { id: 'seller', s: 'trade', kz: 'Сатушы-кеңесші', ru: 'Продавец-консультант' },
  // Сервис, общепит и туризм
  { id: 'cook', s: 'service', kz: 'Аспаз', ru: 'Повар' },
  { id: 'confectioner', s: 'service', kz: 'Кондитер', ru: 'Кондитер' },
  { id: 'hairdresser', s: 'service', kz: 'Шаштараз', ru: 'Парикмахер' },
  { id: 'hotel_admin', s: 'service', kz: 'Қонақ үй әкімшісі', ru: 'Администратор гостиницы' },
  { id: 'tour_manager', s: 'service', kz: 'Туризм менеджері', ru: 'Менеджер по туризму' },
  { id: 'tailor', s: 'service', kz: 'Тігінші', ru: 'Швея или портной' },
  // Сельское хозяйство и ветеринария
  { id: 'agronomist', s: 'agro', kz: 'Агроном', ru: 'Агроном' },
  { id: 'veterinarian', s: 'agro', kz: 'Ветеринар', ru: 'Ветеринар' },
  { id: 'farmer', s: 'agro', kz: 'Фермер', ru: 'Фермер' },
  { id: 'zootechnician', s: 'agro', kz: 'Зоотехник', ru: 'Зоотехник' },
  { id: 'agro_engineer', s: 'agro', kz: 'Агроинженер', ru: 'Агроинженер' },
  // Искусство, спорт и медиа
  { id: 'journalist', s: 'creative', kz: 'Журналист', ru: 'Журналист' },
  { id: 'photographer', s: 'creative', kz: 'Фотограф', ru: 'Фотограф' },
  { id: 'musician', s: 'creative', kz: 'Музыкант', ru: 'Музыкант' },
  { id: 'sports_coach', s: 'creative', kz: 'Спорт жаттықтырушысы', ru: 'Тренер' },
  { id: 'graphic_designer', s: 'creative', kz: 'Графикалық дизайнер', ru: 'Графический дизайнер' },
  { id: 'smm', s: 'creative', kz: 'SMM маманы', ru: 'SMM-специалист' },
  // Своё дело
  { id: 'entrepreneur', s: 'business', kz: 'Кәсіпкер', ru: 'Предприниматель' },
  { id: 'craftsman', s: 'business', kz: 'Өз шеберханасы бар шебер', ru: 'Мастер со своей мастерской' },
  { id: 'online_seller', s: 'business', kz: 'Онлайн-дүкен иесі', ru: 'Владелец онлайн-магазина' },
  { id: 'cafe_owner', s: 'business', kz: 'Кафе иесі', ru: 'Владелец кафе' },
];

export const EDU = [
  { id: 'school', kz: 'Мектептен кейін бірден жұмыс', ru: 'Сразу после школы — работа' },
  { id: 'courses', kz: 'Мектеп → курстар', ru: 'Школа → курсы' },
  { id: 'college', kz: 'Мектеп → колледж', ru: 'Школа → колледж' },
  { id: 'university', kz: 'Мектеп → ЖОО', ru: 'Школа → вуз' },
  { id: 'college_university', kz: 'Мектеп → колледж → ЖОО', ru: 'Школа → колледж → вуз' },
];

// parent — тип заведения; city — Актобе, область или другое место
export const INSTITUTIONS = [
  { id: 'aru_zhubanov', parent: 'university', city: 'aktobe', kz: 'Қ. Жұбанов атындағы Ақтөбе өңірлік университеті', ru: 'Актюбинский региональный университет им. К. Жубанова' },
  { id: 'zkmu_ospanov', parent: 'university', city: 'aktobe', kz: 'М. Оспанов атындағы Батыс Қазақстан медицина университеті', ru: 'Западно-Казахстанский медицинский университет им. М. Оспанова' },
  { id: 'baishev', parent: 'university', city: 'aktobe', kz: 'С. Бәйішев атындағы Ақтөбе университеті', ru: 'Актюбинский университет им. С. Баишева' },
  { id: 'univ_kz_other', parent: 'university', city: 'other', kz: 'Қазақстанның басқа қаласындағы ЖОО', ru: 'Вуз в другом городе Казахстана' },
  { id: 'univ_abroad', parent: 'university', city: 'abroad', kz: 'Шетелдегі ЖОО', ru: 'Вуз за рубежом' },
  { id: 'col_polytech', parent: 'college', city: 'aktobe', kz: 'Ақтөбе жоғары политехникалық колледжі', ru: 'Актюбинский высший политехнический колледж' },
  { id: 'col_medical', parent: 'college', city: 'aktobe', kz: 'Мәншүк Мәметова атындағы Ақтөбе жоғары медициналық колледжі', ru: 'Актюбинский высший медицинский колледж им. Маншук Маметовой' },
  { id: 'col_humanitarian', parent: 'college', city: 'aktobe', kz: 'Ақтөбе жоғары гуманитарлық колледжі', ru: 'Актюбинский высший гуманитарный колледж' },
  { id: 'col_industrial_prof', parent: 'college', city: 'aktobe', kz: 'Ақтөбе индустриалды-кәсіптік колледжі', ru: 'Актюбинский индустриально-профессиональный колледж' },
  { id: 'col_transport', parent: 'college', city: 'aktobe', kz: 'Ақтөбе көлік, байланыс және жаңа технологиялар колледжі', ru: 'Актюбинский колледж транспорта, связи и новых технологий' },
  { id: 'col_construction_tech', parent: 'college', city: 'aktobe', kz: 'Ақтөбе құрылыс-техникалық колледжі', ru: 'Актюбинский строительно-технический колледж' },
  { id: 'col_construction_mount', parent: 'college', city: 'aktobe', kz: 'Ақтөбе құрылыс-монтаж колледжі', ru: 'Актюбинский строительно-монтажный колледж' },
  { id: 'col_industrial_tech', parent: 'college', city: 'aktobe', kz: 'Ақтөбе өнеркәсіптік технологиялар колледжі', ru: 'Актюбинский колледж промышленных технологий' },
  { id: 'col_tech_tech', parent: 'college', city: 'aktobe', kz: 'Ақтөбе техникалық-технологиялық колледжі', ru: 'Актюбинский технико-технологический колледж' },
  { id: 'col_road', parent: 'college', city: 'aktobe', kz: 'Ақтөбе автомобиль-жол колледжі', ru: 'Актюбинский автомобильно-дорожный колледж' },
  { id: 'col_service', parent: 'college', city: 'aktobe', kz: 'Ақтөбе сервис колледжі', ru: 'Актюбинский колледж сервиса' },
  { id: 'col_music', parent: 'college', city: 'aktobe', kz: 'А. Жұбанов атындағы Ақтөбе музыкалық колледжі', ru: 'Актюбинский музыкальный колледж им. А. Жубанова' },
  { id: 'col_agro', parent: 'college', city: 'aktobe', kz: 'Ш. Берсиев атындағы Ақтөбе жоғары аграрлық-техникалық колледжі', ru: 'Актюбинский высший аграрно-технический колледж им. Ш. Берсиева' },
  { id: 'col_multi_zhubanov', parent: 'college', city: 'aktobe', kz: 'Қ. Жұбанов атындағы АӨУ көпсалалы колледжі', ru: 'Многопрофильный колледж АРУ им. К. Жубанова' },
  { id: 'col_khromtau', parent: 'college', city: 'region', kz: 'Хромтау тау-кен техникалық жоғары колледжі', ru: 'Хромтауский горно-технический высший колледж' },
  { id: 'col_kandyagash', parent: 'college', city: 'region', kz: 'Қандыағаш өнеркәсіптік-экономикалық колледжі', ru: 'Кандыагашский промышленно-экономический колледж' },
  { id: 'col_aktobe_other', parent: 'college', city: 'aktobe', kz: 'Ақтөбедегі басқа колледж', ru: 'Другой колледж Актобе' },
  { id: 'col_kz_other', parent: 'college', city: 'other', kz: 'Қазақстанның басқа қаласындағы колледж', ru: 'Колледж в другом городе Казахстана' },
];

export const WORK_PLACE = [
  { id: 'city', kz: 'Ақтөбе қаласында', ru: 'В Актобе' },
  { id: 'region', kz: 'Ақтөбе облысында (вахта да)', ru: 'В Актюбинской области (и вахта)' },
  { id: 'remote', kz: 'Қашықтан', ru: 'Удалённо' },
];

export const EMPLOYER = [
  { id: 'large', kz: 'Ірі кәсіпорын', ru: 'Крупное предприятие' },
  { id: 'small', kz: 'Шағын немесе орта бизнес', ru: 'Малый или средний бизнес' },
  { id: 'state', kz: 'Мемлекеттік мекеме', ru: 'Государственное учреждение' },
  { id: 'school_hospital', kz: 'Мектеп, колледж немесе аурухана', ru: 'Школа, колледж или больница' },
  { id: 'own', kz: 'Өз ісім', ru: 'Своё дело' },
];

// вилки дохода «на руки» в месяц; ученик видит только сводку по сфере при 5+ карточках
export const INCOME = [
  { id: 'i1', kz: '200 мың ₸ дейін', ru: 'до 200 тыс. ₸' },
  { id: 'i2', kz: '200–350 мың ₸', ru: '200–350 тыс. ₸' },
  { id: 'i3', kz: '350–500 мың ₸', ru: '350–500 тыс. ₸' },
  { id: 'i4', kz: '500–800 мың ₸', ru: '500–800 тыс. ₸' },
  { id: 'i5', kz: '800 мың – 1,2 млн ₸', ru: '800 тыс. – 1,2 млн ₸' },
  { id: 'i6', kz: '1,2 млн ₸-дан жоғары', ru: 'больше 1,2 млн ₸' },
];

export const OFFERS = [
  { id: 'talk', kz: '15 минуттық әңгіме', ru: 'Разговор на 15 минут' },
  { id: 'visit', kz: 'Жұмысқа топпен бір сағатқа келу (мұғаліммен)', ru: 'Визит группы на работу на час (с учителем)' },
  { id: 'task', kz: 'Оқу мини-тапсырмасы', ru: 'Учебная мини-задача' },
];

export const DICT_KINDS = {
  sphere: SPHERES,
  profession: PROFESSIONS.map((p) => ({ id: p.id, parent: p.s })),
  edu: EDU,
  institution: INSTITUTIONS,
  work_place: WORK_PLACE,
  employer: EMPLOYER,
  income: INCOME,
  offer: OFFERS,
};
