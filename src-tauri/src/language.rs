//! O idioma do que aparece fora da tela, como as janelas de escolher arquivo, e o dos vídeos novos.
//! Quem decide é a tela, que conhece a escolha da pessoa e o idioma do computador. Os avisos de erro
//! saem sempre em português daqui, e a tela traduz ao mostrar.

use crate::error::Result;
use crate::validate;
use std::sync::{PoisonError, RwLock};

struct Current {
    english: bool,
    videos: String,
}

static CURRENT: RwLock<Current> = RwLock::new(Current {
    english: false,
    videos: String::new(),
});

fn checked(language: &str, videos: &str) -> Result<Current> {
    Ok(Current {
        english: validate::one_of(language, &["pt", "en"], "idioma")? == "en",
        videos: validate::name(videos, "idioma", 20)?,
    })
}

pub fn set(language: &str, videos: &str) -> Result<()> {
    let next = checked(language, videos)?;
    *CURRENT.write().unwrap_or_else(PoisonError::into_inner) = next;
    Ok(())
}

pub fn english() -> bool {
    CURRENT
        .read()
        .unwrap_or_else(PoisonError::into_inner)
        .english
}

pub fn say(portuguese: &'static str, in_english: &'static str) -> &'static str {
    if english() {
        in_english
    } else {
        portuguese
    }
}

/// Em que idioma um vídeo nasce, se o canal não tem padrão. Português enquanto a tela não disser.
pub fn of_videos() -> String {
    let current = CURRENT.read().unwrap_or_else(PoisonError::into_inner);
    match current.videos.as_str() {
        "" => "pt-BR".into(),
        videos => videos.into(),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    // `set` vale para o programa inteiro e mudaria os outros testes, que rodam ao mesmo tempo.
    #[test]
    fn only_known_languages_and_portuguese_until_told() {
        assert!(checked("en", "en").unwrap().english);
        assert!(!checked("pt", "es").unwrap().english);
        assert!(checked("system", "en").is_err());
        assert!(checked("en", "").is_err());
        assert!(checked("en", &"x".repeat(21)).is_err());
        assert_eq!(say("Sim", "Yes"), "Sim");
        assert_eq!(of_videos(), "pt-BR");
    }
}
