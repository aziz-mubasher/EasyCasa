import { numberWords } from './pack';
import { foldMatchText, tokensOf } from './normalize';

export type ChoiceOption = { id: string; label: string };

export type ChoiceMatch =
  | { kind: 'one'; id: string }
  | { kind: 'none' }
  | { kind: 'many' };

const MAX_NUMBER_TOKENS = 4;

/**
 * Deterministic list match. Label first (any length). Number words and digits
 * only when the transcript is four tokens or fewer. Never guesses.
 */
export function matchChoice(transcript: string, options: ChoiceOption[], locale: string): ChoiceMatch {
  const tokens = tokensOf(transcript);
  if (tokens.length === 0 || options.length === 0) return { kind: 'none' };

  const labelHits = new Set<string>();
  for (const option of options) {
    const label = foldMatchText(option.label);
    if (!label) continue;
    const labelTokens = label.split(' ');
    if (containsTokenSequence(tokens, labelTokens)) labelHits.add(option.id);
  }
  if (labelHits.size === 1) return { kind: 'one', id: [...labelHits][0]! };
  if (labelHits.size > 1) return { kind: 'many' };

  if (tokens.length > MAX_NUMBER_TOKENS) return { kind: 'none' };

  const numberHits = new Set<string>();
  const words = numberWords(locale);
  for (const token of tokens) {
    if (/^\d+$/.test(token)) {
      const index = Number(token) - 1;
      const option = options[index];
      if (option && Number.isInteger(index)) numberHits.add(option.id);
      continue;
    }
    for (let i = 0; i < words.length && i < options.length; i += 1) {
      const variants = words[i] ?? [];
      if (variants.some((variant) => foldMatchText(variant) === token)) {
        const option = options[i];
        if (option) numberHits.add(option.id);
      }
    }
  }
  if (numberHits.size === 1) return { kind: 'one', id: [...numberHits][0]! };
  if (numberHits.size > 1) return { kind: 'many' };
  return { kind: 'none' };
}

function containsTokenSequence(haystack: string[], needle: string[]): boolean {
  if (needle.length === 0 || needle.length > haystack.length) return false;
  for (let i = 0; i <= haystack.length - needle.length; i += 1) {
    let same = true;
    for (let j = 0; j < needle.length; j += 1) {
      if (haystack[i + j] !== needle[j]) {
        same = false;
        break;
      }
    }
    if (same) return true;
  }
  return false;
}
