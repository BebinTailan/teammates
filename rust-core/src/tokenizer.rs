//! Fast, Unicode- and code-aware BPE token estimator with optional calibration.
//! Significantly more accurate than naive `chars / 4` on code, JSON, French accents, and CJK.

pub fn estimate_tokens(text: &str, calibration: f64) -> usize {
    if text.is_empty() {
        return 0;
    }
    let scale = if calibration.is_finite() && calibration >= 0.5 && calibration <= 2.0 {
        calibration
    } else {
        1.0
    };

    let mut units: f64 = 0.0;
    let mut word_len: usize = 0;
    let mut digits_len: usize = 0;

    let flush_word = |wlen: &mut usize, acc: &mut f64| {
        if *wlen > 0 {
            // Typical BPE merges ~4.2 ASCII word chars per token, slightly more splits for long camelCase/snake_case
            *acc += ((*wlen as f64) / 4.0).ceil().max(1.0);
            *wlen = 0;
        }
    };
    let flush_digits = |dlen: &mut usize, acc: &mut f64| {
        if *dlen > 0 {
            // Numbers tokenize roughly 2.5-3 digits per token in modern BPE (cl100k/o200k)
            *acc += ((*dlen as f64) / 3.0).ceil().max(1.0);
            *dlen = 0;
        }
    };

    let mut prev_ws = false;
    for ch in text.chars() {
        if ch.is_ascii_alphabetic() {
            flush_digits(&mut digits_len, &mut units);
            word_len += 1;
            prev_ws = false;
        } else if ch.is_ascii_digit() {
            flush_word(&mut word_len, &mut units);
            digits_len += 1;
            prev_ws = false;
        } else if ch.is_whitespace() {
            flush_word(&mut word_len, &mut units);
            flush_digits(&mut digits_len, &mut units);
            if ch == '\n' {
                units += 0.65;
            } else if !prev_ws {
                // Single spaces usually attach to the next word token
                units += 0.1;
            } else {
                // Indentation runs merge ~4 spaces per token
                units += 0.25;
            }
            prev_ws = true;
        } else if ch.is_ascii_punctuation() {
            flush_word(&mut word_len, &mut units);
            flush_digits(&mut digits_len, &mut units);
            // Code operators & JSON braces/quotes often consume ~0.75-1.0 tokens each
            units += 0.85;
            prev_ws = false;
        } else {
            flush_word(&mut word_len, &mut units);
            flush_digits(&mut digits_len, &mut units);
            let cp = ch as u32;
            if (0x00C0..=0x024F).contains(&cp) {
                // Latin accented characters (French, Spanish, German): ~0.45 token each inside words
                units += 0.45;
            } else if (0x4E00..=0x9FFF).contains(&cp)
                || (0x3040..=0x30FF).contains(&cp)
                || (0xAC00..=0xD7AF).contains(&cp)
            {
                // CJK / Hangul: ~1.15 tokens per char
                units += 1.15;
            } else {
                // Emojis & rare symbols: ~2.0 tokens
                units += 2.0;
            }
            prev_ws = false;
        }
    }
    flush_word(&mut word_len, &mut units);
    flush_digits(&mut digits_len, &mut units);

    (units * scale).ceil().max(1.0) as usize
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn handles_empty_and_multilingual() {
        assert_eq!(estimate_tokens("", 1.0), 0);
        let en = estimate_tokens("Hello world, this is a simple sentence.", 1.0);
        assert!((7..=14).contains(&en), "en={}", en);
        let fr = estimate_tokens("Économie de quota 5h avec orchestration multi-IA 🚀", 1.0);
        assert!(fr >= 10 && fr <= 24, "fr={}", fr);
        let code = estimate_tokens("export async function resolveTier(a, b) { return a?.id ?? b; }", 1.0);
        assert!(code >= 14 && code <= 30, "code={}", code);
    }

    #[test]
    fn respects_calibration_factor() {
        let base = estimate_tokens("function test(x) { return x + 1; }", 1.0);
        let cal = estimate_tokens("function test(x) { return x + 1; }", 1.25);
        assert!(cal >= base);
    }
}
