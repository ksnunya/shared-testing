const junk = /^(?:asdf(?:ghjkl)?|qwerty(?:uiop)?|lorem ipsum(?: dolor sit amet)?|blah(?: blah)*|test(?: test)+|abc(?: abc)+|spam(?: spam)*)[.! ]*$/iu;
const abuse = /\b(?:fuck|fucking|motherfucker|bitch|asshole|cunt)\s+you\b|\byou(?:'re| are)\s+(?:an?\s+)?(?:fucking\s+)?(?:asshole|bitch|cunt|motherfucker)\b/iu;

export function validateText(value, label, maximum) {
  const reject = message => {
    throw Object.assign(new Error(`${label} ${message}`), { status: 400 });
  };
  if (typeof value !== 'string') reject('must be text.');
  if (value.length > maximum) reject(`must be at most ${maximum} characters.`);
  const normalized = value.normalize('NFKC').replace(/[\p{Default_Ignorable_Code_Point}]/gu, '');
  const text = normalized.trim().replace(/\s+/gu, ' ');
  if (!text) reject('cannot be blank.');
  if (/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/u.test(normalized)) reject('contains unsupported control characters.');
  if (junk.test(text) || /^([\p{L}]{1,8})(?:\s*\1){4,}$/iu.test(text) ||
      /^(\S)\1{11,}$/iu.test(text) || /(\p{L})\1{15,}/iu.test(text)) {
    reject('contains placeholder or repeated text. Describe what you observed.');
  }
  if (abuse.test(text)) reject('contains abusive language. Describe the issue without personal insults.');
  return value.trim();
}

export function surveyTextFlags(textAnswers) {
  const comparable = textAnswers.map(text => text.normalize('NFKC').trim().toLowerCase().replace(/\s+/gu, ' '));
  const flags = [];
  if (comparable.some(text => /^[a-z]{18,}$/u.test(text) && !/[aeiou]/u.test(text))) {
    flags.push('Unusual text pattern');
  }
  if (comparable.some((text, index) => text.length >= 20 && comparable.indexOf(text) !== index)) {
    flags.push('Identical text across questions');
  }
  return flags;
}
