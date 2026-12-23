use serde::ser::{Serialize, SerializeStruct, Serializer};

/// Erro devolvido ao frontend como `{ code, message }`, com mensagem pronta para exibir.
#[derive(Debug, thiserror::Error)]
pub enum AppError {
    #[error("{0}")]
    Invalid(String),
    #[error("{0} não existe mais.")]
    NotFound(&'static str),
    #[error("{0}")]
    Conflict(String),
    #[error("Não foi possível abrir os dados do NewzStudio. {0}")]
    Unavailable(String),
    #[error("Não foi possível acessar os dados: {0}")]
    Database(#[from] rusqlite::Error),
    #[error("Não foi possível usar o arquivo: {0}")]
    File(#[from] std::io::Error),
    /// O motivo é sempre um texto fixo: nunca o conteúdo guardado.
    #[error("Não foi possível usar o cofre de senhas do sistema: {0}.")]
    Vault(&'static str),
    #[error("{0}")]
    Google(String),
}

impl From<crate::google::Failure> for AppError {
    fn from(failure: crate::google::Failure) -> Self {
        Self::Google(failure.message)
    }
}

pub type Result<T> = std::result::Result<T, AppError>;

impl AppError {
    pub fn invalid(message: impl Into<String>) -> Self {
        Self::Invalid(message.into())
    }

    fn code(&self) -> &'static str {
        match self {
            Self::Invalid(_) => "invalid",
            Self::NotFound(_) => "not_found",
            Self::Conflict(_) => "conflict",
            Self::Unavailable(_) => "unavailable",
            Self::Database(_) => "database",
            Self::File(_) => "file",
            Self::Vault(_) => "vault",
            Self::Google(_) => "google",
        }
    }
}

impl Serialize for AppError {
    fn serialize<S: Serializer>(&self, serializer: S) -> std::result::Result<S::Ok, S::Error> {
        let mut out = serializer.serialize_struct("AppError", 2)?;
        out.serialize_field("code", self.code())?;
        out.serialize_field("message", &self.to_string())?;
        out.end()
    }
}
