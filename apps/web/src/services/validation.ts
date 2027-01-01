const VN_PHONE_REGEX = /^0[35789]\d{8}$/;
const ALLOWED_STREET_CHARS = /^[0-9A-Za-zÀ-ỹà-ỹĐđ\s,./\-()']+$/;
const REPEAT_CHAR_REGEX = /([^\d\s])\1{3,}/i;
const CONSONANT_CLUSTER_REGEX = /[bcdfghjklmnpqrstvwxz]{4,}/;
const VOWEL_REGEX = /[aeiouy]/;

const ALLOWED_SHORT_ABBREVS = new Set([
  'tp', 'tphcm', 'hcm', 'hn', 'dn', 'q', 'p', 'tx', 'tt',
  'ql', 'tl', 'kcn', 'kdt', 'cc', 'ct', 'bt', 'td', 'gv',
  'pmh', 'lmd', 'st', 'nd', 'bl', 'ch', 'th', 'nh', 'kh',
  'ktx', 'tnhh', 'tttm', 'ubnd', 'cnc', 'spkt', 'dhqg', 'hxh', 'ccmn', 'vpdd',
]);

const STREET_KEYWORDS = new Set([
  'so', 'duong', 'hem', 'ngo', 'ngach', 'ap', 'thon', 'xom',
  'to', 'khu', 'toa', 'chung', 'cu', 'lo', 'kiet', 'quoc',
  'tinh', 'dai', 'pho', 'lang', 'cum', 'block', 'tang', 'phong',
]);

export function stripVietnameseAccents(text: string): string {
  return text
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function sanitizePhoneInput(raw: string): string {
  let digits = (raw || '').replace(/\D/g, '');
  if (digits.startsWith('84') && digits.length >= 11) {
    digits = '0' + digits.slice(2);
  }
  return digits.slice(0, 10);
}

export function validateVietnamesePhone(raw: string): { valid: boolean; error?: string } {
  const phone = (raw || '').trim();
  if (!phone) {
    return { valid: false, error: 'Vui lòng nhập số điện thoại nhận hàng.' };
  }
  if (!/^\d+$/.test(phone)) {
    return { valid: false, error: 'Số điện thoại chỉ được chứa chữ số (0–9), không có chữ cái hay ký tự đặc biệt.' };
  }
  if (phone.length !== 10) {
    return { valid: false, error: `Số điện thoại phải gồm đúng 10 chữ số (hiện có ${phone.length}/10).` };
  }
  if (!VN_PHONE_REGEX.test(phone)) {
    return { valid: false, error: 'Số điện thoại Việt Nam phải bắt đầu bằng đầu số hợp lệ (03, 05, 07, 08, 09).' };
  }
  return { valid: true };
}

export function validateStreetAddress(raw: string): { valid: boolean; error?: string } {
  const street = (raw || '').replace(/\s+/g, ' ').trim();
  if (!street) {
    return { valid: false, error: 'Vui lòng nhập số nhà, tên đường hoặc tòa nhà.' };
  }
  if (street.length < 5) {
    return { valid: false, error: 'Số nhà, tên đường quá ngắn (tối thiểu 5 ký tự, VD: Số 1 Võ Văn Ngân).' };
  }
  if (!ALLOWED_STREET_CHARS.test(street)) {
    return { valid: false, error: 'Địa chỉ chứa ký tự đặc biệt không hợp lệ.' };
  }
  if (REPEAT_CHAR_REGEX.test(street)) {
    return { valid: false, error: 'Địa chỉ chứa ký tự lặp vô nghĩa, vui lòng nhập địa chỉ có thật.' };
  }

  const ascii = stripVietnameseAccents(street);
  const cleaned = ascii.replace(/[^a-z0-9]+/g, ' ').trim();
  const allWords = cleaned.split(/\s+/).filter(Boolean);
  if (allWords.length < 2) {
    return { valid: false, error: 'Vui lòng nhập đầy đủ số nhà và tên đường (ít nhất 2 từ, VD: 1 Võ Văn Ngân).' };
  }

  const alphaTokens = cleaned.match(/[a-z]+/g) || [];
  if (alphaTokens.length === 0) {
    return { valid: false, error: 'Địa chỉ phải có tên đường / tòa nhà / ấp / thôn, không chỉ nhập mỗi chữ số.' };
  }

  for (const tok of alphaTokens) {
    if (tok.length > 16) {
      return { valid: false, error: 'Địa chỉ chứa chuỗi ký tự không hợp lệ, vui lòng nhập địa chỉ có thật.' };
    }
    if (ALLOWED_SHORT_ABBREVS.has(tok)) continue;
    if (tok.length >= 3) {
      if (!VOWEL_REGEX.test(tok) || CONSONANT_CLUSTER_REGEX.test(tok)) {
        return { valid: false, error: `Từ "${tok}" không hợp lệ — vui lòng nhập đúng tên đường/địa chỉ có thật.` };
      }
    }
  }

  const hasDigit = /\d/.test(street);
  const hasKeyword = allWords.some((w) => STREET_KEYWORDS.has(w));
  if (!hasDigit && !hasKeyword) {
    return {
      valid: false,
      error: 'Địa chỉ cần có số nhà (VD: 123 Nguyễn Trãi) hoặc từ khóa như Đường, Hẻm, Ngõ, Ấp, Thôn, Tòa nhà...',
    };
  }

  return { valid: true };
}

const PROVINCE_SHORT_CODES: Record<string, string> = {
  'ho chi minh': 'HCM',
  'ha noi': 'HN',
  'da nang': 'DN',
  'hai phong': 'HP',
  'can tho': 'CT',
  'an giang': 'AG',
  'ba ria vung tau': 'VT',
  'bac giang': 'BG',
  'bac kan': 'BK',
  'bac lieu': 'BL',
  'bac ninh': 'BN',
  'ben tre': 'BT',
  'binh dinh': 'BDI',
  'binh duong': 'BD',
  'binh phuoc': 'BP',
  'binh thuan': 'BTH',
  'ca mau': 'CM',
  'cao bang': 'CB',
  'dak lak': 'DLK',
  'dak nong': 'DNO',
  'dien bien': 'DB',
  'dong nai': 'DNI',
  'dong thap': 'DT',
  'gia lai': 'GL',
  'ha giang': 'HG',
  'ha nam': 'HNA',
  'ha tinh': 'HT',
  'hai duong': 'HD',
  'hau giang': 'HGI',
  'hoa binh': 'HB',
  'hung yen': 'HY',
  'khanh hoa': 'KH',
  'kien giang': 'KG',
  'kon tum': 'KT',
  'lai chau': 'LC',
  'lam dong': 'LD',
  'lang son': 'LS',
  'lao cai': 'LCA',
  'long an': 'LA',
  'nam dinh': 'ND',
  'nghe an': 'NA',
  'ninh binh': 'NB',
  'ninh thuan': 'NT',
  'phu tho': 'PT',
  'phu yen': 'PY',
  'quang binh': 'QB',
  'quang nam': 'QNA',
  'quang ngai': 'QNG',
  'quang ninh': 'QNI',
  'quang tri': 'QT',
  'soc trang': 'ST',
  'son la': 'SL',
  'tay ninh': 'TN',
  'thai binh': 'TB',
  'thai nguyen': 'TNG',
  'thanh hoa': 'TH',
  'thua thien hue': 'HUE',
  'tien giang': 'TG',
  'tra vinh': 'TV',
  'tuyen quang': 'TQ',
  'vinh long': 'VL',
  'vinh phuc': 'VP',
  'yen bai': 'YB',
};

function cleanAdminUnitName(raw?: string): string {
  if (!raw) return '';
  let s = stripVietnameseAccents(raw)
    .replace(/[^a-z0-9\s]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const prefixes = ['thanh pho ', 'tp ', 'tinh ', 'quan ', 'huyen ', 'thi xa ', 'tx '];
  for (const pref of prefixes) {
    if (s.startsWith(pref)) {
      s = s.slice(pref.length).trim();
    }
  }
  return s;
}

export function generatePreviewStoreCode(
  provinceName: string,
  districtName: string,
  existingCodes: string[]
): string {
  const provClean = cleanAdminUnitName(provinceName);
  if (!provClean) return '';

  let provCode = PROVINCE_SHORT_CODES[provClean];
  if (!provCode) {
    const parts = provClean.split(/\s+/).filter(Boolean);
    provCode = parts.slice(0, 3).map((w) => w[0]).join('').toUpperCase() || 'VN';
  }

  const distClean = cleanAdminUnitName(districtName);
  let distCode = '';
  if (distClean) {
    if (/^\d+$/.test(distClean)) {
      distCode = `Q${distClean}`;
    } else {
      const dParts = distClean.split(/\s+/).filter(Boolean);
      distCode =
        dParts.length === 1
          ? dParts[0].slice(0, 3).toUpperCase()
          : dParts.slice(0, 4).map((w) => w[0]).join('').toUpperCase();
    }
  }

  const prefix = distCode ? `CN-${provCode}-${distCode}` : `CN-${provCode}`;
  const existingSet = new Set(existingCodes.map((c) => (c || '').trim().toUpperCase()));
  let seq = 1;
  while (seq < 100) {
    const candidate = `${prefix}-${String(seq).padStart(2, '0')}`;
    if (!existingSet.has(candidate)) return candidate;
    seq += 1;
  }
  return `${prefix}-${seq}`;
}
