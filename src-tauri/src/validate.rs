//! Validações de entrada. O frontend também limita os campos, mas quem decide é o backend.

use crate::error::{AppError, Result};
use chrono::{DateTime, NaiveDate, NaiveTime, SecondsFormat, Utc};
use serde::{Deserialize, Deserializer};

pub const STAGES: [&str; 8] = [
    "ideia",
    "roteiro",
    "gravacao",
    "edicao",
    "revisao",
    "pronto",
    "enviado",
    "publicado",
];
pub const FORMATS: [&str; 3] = ["video", "short", "live"];
pub const VISIBILITIES: [&str; 4] = ["private", "unlisted", "public", "scheduled"];
/// Categorias do YouTube que aceitam envios.
pub const CATEGORIES: [&str; 15] = [
    "1", "2", "10", "15", "17", "19", "20", "22", "23", "24", "25", "26", "27", "28", "29",
];

/// Limites do YouTube para título, descrição e tags.
pub const TITLE_MAX: usize = 100;
pub const DESCRIPTION_MAX: usize = 5_000;
const TAG_MAX: usize = 100;
const TAGS_TOTAL_MAX: usize = 500;
/// Cada playlist gasta da cota diária do projeto no Google.
const PLAYLISTS_MAX: usize = 10;

/// Nome de uma linha: sem espaços nas pontas, sem quebras e com tamanho limitado.
pub fn name(value: &str, label: &str, max: usize) -> Result<String> {
    let value = value.trim();
    if value.is_empty() {
        return Err(AppError::invalid(format!("Preencha o campo {label}.")));
    }
    if value.chars().any(char::is_control) {
        return Err(AppError::invalid(format!(
            "O campo {label} deve ter uma linha só."
        )));
    }
    text(value, label, max)
}

/// Texto livre, que pode ficar vazio.
pub fn text(value: &str, label: &str, max: usize) -> Result<String> {
    if value.chars().count() > max {
        return Err(AppError::invalid(format!(
            "O campo {label} aceita até {max} caracteres."
        )));
    }
    Ok(value.to_owned())
}

pub fn one_of(value: &str, allowed: &[&str], label: &str) -> Result<String> {
    if allowed.contains(&value) {
        Ok(value.to_owned())
    } else {
        Err(AppError::invalid(format!("Valor inválido para {label}.")))
    }
}

pub fn color(value: &str) -> Result<String> {
    let valid = value.len() == 7
        && value.starts_with('#')
        && value[1..].bytes().all(|b| b.is_ascii_hexdigit());
    if valid {
        Ok(value.to_ascii_lowercase())
    } else {
        Err(AppError::invalid("Use uma cor no formato #rrggbb."))
    }
}

/// Aceita qualquer fuso em RFC 3339 e normaliza para UTC, sem frações de segundo.
pub fn utc(value: &str) -> Result<String> {
    DateTime::parse_from_rfc3339(value)
        .map(|d| {
            d.with_timezone(&Utc)
                .to_rfc3339_opts(SecondsFormat::Secs, true)
        })
        .map_err(|_| AppError::invalid("Data e hora inválidas."))
}

pub fn day(value: &str) -> Result<String> {
    NaiveDate::parse_from_str(value, "%Y-%m-%d")
        .map(|d| d.format("%Y-%m-%d").to_string())
        .map_err(|_| AppError::invalid("Data inválida."))
}

/// Hora de parede, como "18:00".
pub fn time(value: &str) -> Result<String> {
    NaiveTime::parse_from_str(value, "%H:%M")
        .map(|time| time.format("%H:%M").to_string())
        .map_err(|_| AppError::invalid("Horário inválido."))
}

/// Identificadores de playlists, como o YouTube os escreve.
pub fn playlists(values: &[String]) -> Result<Vec<String>> {
    let mut out: Vec<String> = Vec::new();
    for id in values {
        let valid = (2..=64).contains(&id.len())
            && id
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b"_-".contains(&b));
        if !valid {
            return Err(AppError::invalid("Playlist inválida."));
        }
        if !out.contains(id) {
            out.push(id.clone());
        }
    }
    if out.len() > PLAYLISTS_MAX {
        return Err(AppError::invalid(format!(
            "Escolha até {PLAYLISTS_MAX} playlists por vídeo."
        )));
    }
    Ok(out)
}

pub fn time_zone(value: &str) -> Result<String> {
    let valid = (1..=64).contains(&value.len())
        && value
            .bytes()
            .all(|b| b.is_ascii_alphanumeric() || b"/_+-".contains(&b));
    if valid {
        Ok(value.to_owned())
    } else {
        Err(AppError::invalid("Fuso horário inválido."))
    }
}

/// Remove vazias e repetidas e aplica a contagem do YouTube: tags com espaço
/// custam dois caracteres a mais e cada separador conta um.
pub fn tags(values: &[String]) -> Result<Vec<String>> {
    let mut out: Vec<String> = Vec::new();
    for value in values {
        let tag = value.trim();
        if tag.is_empty() || out.iter().any(|t| t.to_lowercase() == tag.to_lowercase()) {
            continue;
        }
        if tag.contains(',') || tag.chars().any(char::is_control) {
            return Err(AppError::invalid(
                "Uma tag não pode ter vírgula nem quebra de linha.",
            ));
        }
        out.push(text(tag, "tag", TAG_MAX)?);
    }
    let total: usize = out
        .iter()
        .map(|t| t.chars().count() + if t.contains(' ') { 2 } else { 0 })
        .sum::<usize>()
        + out.len().saturating_sub(1);
    if total > TAGS_TOTAL_MAX {
        return Err(AppError::invalid(format!(
            "As tags somam {total} caracteres; o YouTube aceita até {TAGS_TOTAL_MAX}."
        )));
    }
    Ok(out)
}

/// Diferencia campo ausente (`None`) de campo enviado como `null` (`Some(None)`).
pub fn present<'de, D, T>(deserializer: D) -> std::result::Result<Option<T>, D::Error>
where
    D: Deserializer<'de>,
    T: Deserialize<'de>,
{
    T::deserialize(deserializer).map(Some)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn list(values: &[&str]) -> Vec<String> {
        values.iter().map(|v| v.to_string()).collect()
    }

    #[test]
    fn names_are_trimmed_and_limited() {
        assert_eq!(name("  Olá  ", "título", 10).unwrap(), "Olá");
        assert!(name("   ", "título", 10).is_err());
        assert!(name("a\nb", "título", 10).is_err());
        // O limite conta caracteres, não bytes.
        assert!(name(&"é".repeat(100), "título", TITLE_MAX).is_ok());
        assert!(name(&"é".repeat(101), "título", TITLE_MAX).is_err());
    }

    #[test]
    fn dates_are_normalized_to_utc() {
        assert_eq!(
            utc("2026-12-22T18:00:00-03:00").unwrap(),
            "2026-12-22T21:00:00Z"
        );
        assert_eq!(
            utc("2026-12-22T21:00:00.000Z").unwrap(),
            "2026-12-22T21:00:00Z"
        );
        assert!(utc("2026-12-22").is_err());
        assert!(utc("2026-13-01T00:00:00Z").is_err());
        assert!(day("2026-02-30").is_err());
        assert_eq!(day("2028-02-29").unwrap(), "2028-02-29");
    }

    #[test]
    fn times_and_playlists() {
        assert_eq!(time("08:05").unwrap(), "08:05");
        for bad in ["", "24:00", "18:60", "18h", "18:00:00"] {
            assert!(time(bad).is_err(), "{bad}");
        }
        assert_eq!(playlists(&list(&["PL_a-1", "PL_a-1"])).unwrap(), ["PL_a-1"]);
        for bad in ["", "a", "PL 1", "PL&x=1", &"x".repeat(65)] {
            assert!(playlists(&list(&[bad])).is_err(), "{bad}");
        }
        let many: Vec<String> = (0..11).map(|i| format!("PL{i}")).collect();
        assert!(playlists(&many).is_err());
    }

    #[test]
    fn colors_and_zones() {
        assert_eq!(color("#A45FC0").unwrap(), "#a45fc0");
        for bad in ["a45fc0", "#a45fc", "#a45fcg", "#ééé", "red"] {
            assert!(color(bad).is_err(), "{bad}");
        }
        assert!(time_zone("America/Sao_Paulo").is_ok());
        assert!(time_zone("Etc/GMT+3").is_ok());
        assert!(time_zone("").is_err());
        assert!(time_zone("a b").is_err());
    }

    #[test]
    fn tags_follow_youtube_counting() {
        assert_eq!(
            tags(&list(&[" minecraft ", "", "Minecraft", "jogo retrô"])).unwrap(),
            list(&["minecraft", "jogo retrô"])
        );
        assert!(tags(&list(&["a,b"])).is_err());
        assert!(tags(&["x".repeat(101)]).is_err());

        // 5 tags de 99 + 4 separadores = 499; com um espaço em uma delas passa de 500.
        let mut many: Vec<String> = ('a'..='e').map(|c| c.to_string().repeat(99)).collect();
        assert!(tags(&many).is_ok());
        many[0] = format!("{} {}", "a".repeat(49), "a".repeat(49));
        assert!(tags(&many).is_err());
    }
}
