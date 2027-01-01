/**
 * D137 item 3: the words of every hotel partner screen in one list. A screen that names these things takes them from
 * here, so a small business reads the same word everywhere ("Kontenjan" was "how many rooms are open for sale").
 */
export const WORDS = {
  /** was "Kontenjan" */
  allotment: 'Satışa açık oda',
  /** was "Fiyat planı" */
  ratePlan: 'Fiyat seçeneği',
  ratePlans: 'Fiyat seçenekleri',
  /** was "Pansiyon tipi" */
  mealPlan: 'Yemek düzeni',
  /** was "Yayın talebi" / "Yayın için gönder" */
  publish: 'Siteye koy',
} as const;

/** The old words and their replacement, for the check that no hotel screen uses an old word again. */
export const OLD_WORDS: readonly [string, string][] = [
  ['Kontenjan', WORDS.allotment],
  ['Fiyat planı', WORDS.ratePlan],
  ['Fiyat planları', WORDS.ratePlans],
  ['Pansiyon tipi', WORDS.mealPlan],
  ['Yayın talebi', WORDS.publish],
];
