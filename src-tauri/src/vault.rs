//! Cofre do sistema (no Windows, o Gerenciador de Credenciais). Autorizações, sessões de envio e
//! a credencial do Google só existem aqui: nunca no banco, nas cópias, nas exportações ou nos avisos.

use crate::error::{AppError, Result};

pub enum Vault {
    System {
        service: String,
    },
    #[cfg(test)]
    Memory(std::sync::Mutex<std::collections::HashMap<String, String>>),
}

fn failed(error: keyring::Error) -> AppError {
    // Só o tipo do erro: o texto completo pode citar o conteúdo.
    let reason = match error {
        keyring::Error::NoStorageAccess(_) => "o acesso foi negado",
        keyring::Error::TooLong(..) => "o conteúdo é grande demais",
        keyring::Error::NoDefaultStore => "ele não está disponível",
        _ => "ele não respondeu como esperado",
    };
    AppError::Vault(reason)
}

impl Vault {
    pub fn system(service: String) -> Self {
        Self::System { service }
    }

    #[cfg(test)]
    pub fn memory() -> Self {
        Self::Memory(Default::default())
    }

    pub fn get(&self, key: &str) -> Result<Option<String>> {
        match self {
            Self::System { service } => {
                match keyring::Entry::new(service, key).and_then(|entry| entry.get_secret()) {
                    Ok(bytes) => Ok(String::from_utf8(bytes).ok()),
                    Err(keyring::Error::NoEntry) => Ok(None),
                    Err(error) => Err(failed(error)),
                }
            }
            #[cfg(test)]
            Self::Memory(map) => Ok(map.lock().unwrap().get(key).cloned()),
        }
    }

    pub fn set(&self, key: &str, value: &str) -> Result<()> {
        match self {
            Self::System { service } => keyring::Entry::new(service, key)
                .and_then(|entry| entry.set_secret(value.as_bytes()))
                .map_err(failed),
            #[cfg(test)]
            Self::Memory(map) => {
                map.lock().unwrap().insert(key.into(), value.into());
                Ok(())
            }
        }
    }

    pub fn delete(&self, key: &str) -> Result<()> {
        match self {
            Self::System { service } => {
                match keyring::Entry::new(service, key).and_then(|entry| entry.delete_credential())
                {
                    Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
                    Err(error) => Err(failed(error)),
                }
            }
            #[cfg(test)]
            Self::Memory(map) => {
                map.lock().unwrap().remove(key);
                Ok(())
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Usa o cofre de verdade, com um nome só deste teste, e não deixa nada para trás.
    #[test]
    fn the_system_vault_keeps_long_values_and_forgets_them() {
        let vault = Vault::system(format!("NewzStudio-teste-{}", std::process::id()));
        assert_eq!(vault.get("nada").unwrap(), None);
        let long = "https://exemplo.invalid/?upload_id=ação".repeat(40);
        vault.set("envio-1", &long).unwrap();
        assert_eq!(vault.get("envio-1").unwrap().as_deref(), Some(&*long));
        vault.delete("envio-1").unwrap();
        vault.delete("envio-1").unwrap();
        assert_eq!(vault.get("envio-1").unwrap(), None);
    }
}
