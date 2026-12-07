export interface Language { code: string; name: string; native: string }

export const LANGUAGES: Language[] = [
  ["en","English","English"],["es","Spanish","Español"],["fr","French","Français"],["de","German","Deutsch"],["it","Italian","Italiano"],["pt","Portuguese","Português"],["nl","Dutch","Nederlands"],["sv","Swedish","Svenska"],["no","Norwegian","Norsk"],["da","Danish","Dansk"],["fi","Finnish","Suomi"],["pl","Polish","Polski"],["cs","Czech","Čeština"],["sk","Slovak","Slovenčina"],["hu","Hungarian","Magyar"],["ro","Romanian","Română"],["bg","Bulgarian","Български"],["el","Greek","Ελληνικά"],["uk","Ukrainian","Українська"],["ru","Russian","Русский"],["tr","Turkish","Türkçe"],["ar","Arabic","العربية"],["he","Hebrew","עברית"],["fa","Persian","فارسی"],["ur","Urdu","اردو"],["hi","Hindi","हिन्दी"],["bn","Bengali","বাংলা"],["pa","Punjabi","ਪੰਜਾਬੀ"],["gu","Gujarati","ગુજરાતી"],["mr","Marathi","मराठी"],["ta","Tamil","தமிழ்"],["te","Telugu","తెలుగు"],["kn","Kannada","ಕನ್ನಡ"],["ml","Malayalam","മലയാളം"],["th","Thai","ไทย"],["vi","Vietnamese","Tiếng Việt"],["id","Indonesian","Bahasa Indonesia"],["ms","Malay","Bahasa Melayu"],["tl","Filipino","Filipino"],["zh-Hans","Chinese (Simplified)","简体中文"],["zh-Hant","Chinese (Traditional)","繁體中文"],["ja","Japanese","日本語"],["ko","Korean","한국어"],["sw","Swahili","Kiswahili"],["am","Amharic","አማርኛ"],["yo","Yoruba","Yorùbá"],["ha","Hausa","Hausa"],["zu","Zulu","isiZulu"],["af","Afrikaans","Afrikaans"],["ht","Haitian Creole","Kreyòl ayisyen"],["ca","Catalan","Català"],["eu","Basque","Euskara"],["ga","Irish","Gaeilge"],["cy","Welsh","Cymraeg"],["is","Icelandic","Íslenska"],["et","Estonian","Eesti"],["lv","Latvian","Latviešu"],["lt","Lithuanian","Lietuvių"],["sr","Serbian","Српски"],["hr","Croatian","Hrvatski"],["sl","Slovenian","Slovenščina"],["ne","Nepali","नेपाली"],["si","Sinhala","සිංහල"],["km","Khmer","ខ្មែរ"],["my","Burmese","မြန်မာ"],["mn","Mongolian","Монгол"],["kk","Kazakh","Қазақ"],["uz","Uzbek","Oʻzbek"],["la","Latin","Latina"],
].map(([code, name, native]) => ({ code, name, native }));

export const languageName = (code: string) => LANGUAGES.find((l) => l.code === code)?.name ?? code;

export function searchLanguages(query: string): Language[] {
  const q = query.trim().toLowerCase();
  if (!q) return LANGUAGES;
  return LANGUAGES.filter((l) => l.name.toLowerCase().includes(q) || l.native.toLowerCase().includes(q) || l.code.toLowerCase() === q);
}
