// The girl hero says her own lines in the feminine where Arabic needs it ("رحيمًا" → "رحيمةً").
// Keys are the boy's exact Arabic lines from public/data/encounters.json; every other line is the
// same for both. tools/voice_lines.py reads this file too, so the girl's recordings use these words.
export const GIRL_AR = {
  'سأساعد مَن يحتاج، وأكون رحيمًا بالأيتام!': 'سأساعد مَن يحتاج، وأكون رحيمةً بالأيتام!',
  'سأكون بارًّا بأمّي، وأحبّ كلّ أنبياء الله!': 'سأكون بارّةً بأمّي، وأحبّ كلّ أنبياء الله!',
  'اللهمّ صلِّ وسلّم على نبيّنا محمد! سأكون صادقًا أمينًا.': 'اللهمّ صلِّ وسلّم على نبيّنا محمد! سأكون صادقةً أمينةً.',
};
