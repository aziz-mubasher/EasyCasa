/** Native digits the matcher treats as ASCII before tokenising. */
const NATIVE_DIGITS: Record<string, string> = {
  '٠': '0', '١': '1', '٢': '2', '٣': '3', '٤': '4', '٥': '5', '٦': '6', '٧': '7', '٨': '8', '٩': '9',
  '۰': '0', '۱': '1', '۲': '2', '۳': '3', '۴': '4', '۵': '5', '۶': '6', '۷': '7', '۸': '8', '۹': '9',
  '०': '0', '१': '1', '२': '2', '३': '3', '४': '4', '५': '5', '६': '6', '७': '7', '८': '8', '९': '9',
  '০': '0', '১': '1', '২': '2', '৩': '3', '৪': '4', '৫': '5', '৬': '6', '৭': '7', '৮': '8', '৯': '9',
  '੦': '0', '੧': '1', '੨': '2', '੩': '3', '੪': '4', '੫': '5', '੬': '6', '੭': '7', '੮': '8', '੯': '9',
};

export function foldMatchText(input: string): string {
  const digits = input.replace(/[٠-٩۰-۹०-९০-৯੦-੯]/g, (ch) => NATIVE_DIGITS[ch] ?? ch);
  const stripped = digits.normalize('NFD').replace(/\p{M}/gu, '');
  return stripped.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').replace(/\s+/g, ' ').trim();
}

export function tokensOf(input: string): string[] {
  const folded = foldMatchText(input);
  return folded ? folded.split(' ') : [];
}
