const VN_PHONE_REGEX = /^0[35789]\d{8}$/;
const ALLOWED_STREET_CHARS = /^[0-9A-Za-zÀ-ỹà-ỹĐđ\s,./\-()]+$/;
const REPEAT_CHAR_REGEX = /(.)\1{3,}/i;
const CONSONANT_CLUSTER_REGEX = /[bcdfghjklmnpqrstvwxz]{4,}/;
const VOWEL_REGEX = /[aeiouy]/;

const ALLOWED_SHORT_ABBREVS = new Set([
  'tp', 'tphcm', 'hcm', 'hn', 'dn', 'q', 'p', 'tx', 'tt',
  'ql', 'tl', 'kcn', 'kdt', 'cc', 'ct', 'bt', 'td', 'gv',
  'pmh', 'lmd', 'st', 'nd', 'bl', 'ch', 'th', 'nh', 'kh',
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
  return (raw || '').replace(/\D/g, '').slice(0, 10);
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
