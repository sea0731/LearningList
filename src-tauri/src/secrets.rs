//! Secrets (API keys, tokens) in the Windows Credential Manager. They never go into the
//! database and never back to the UI: the UI only learns whether one is set and its last
//! characters.

#[cfg(test)]
use std::collections::HashMap;
#[cfg(test)]
use std::sync::Mutex;

/// Credential Manager entries are named `<SERVICE>` / `<name>`.
const SERVICE: &str = "com.sea0731.learninglist";

/// The secrets the app keeps.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Hash)]
pub enum SecretName {
    GeminiApiKey,
    HackmdToken,
    GoogleClientId,
    GoogleClientSecret,
    GoogleRefreshToken,
}

impl SecretName {
    fn id(self) -> &'static str {
        match self {
            SecretName::GeminiApiKey => "gemini-api-key",
            SecretName::HackmdToken => "hackmd-token",
            SecretName::GoogleClientId => "google-client-id",
            SecretName::GoogleClientSecret => "google-client-secret",
            SecretName::GoogleRefreshToken => "google-refresh-token",
        }
    }
}

/// Where secrets are kept. The app uses Credential Manager; tests use memory.
pub trait SecretStore: Send + Sync {
    fn get(&self, name: SecretName) -> Result<Option<String>, String>;
    fn set(&self, name: SecretName, value: &str) -> Result<(), String>;
    fn delete(&self, name: SecretName) -> Result<(), String>;
}

/// Windows Credential Manager (through the `keyring` crate).
pub struct CredentialManager;

impl CredentialManager {
    fn entry(name: SecretName) -> Result<keyring::Entry, String> {
        keyring::Entry::new(SERVICE, name.id()).map_err(|e| e.to_string())
    }
}

impl SecretStore for CredentialManager {
    fn get(&self, name: SecretName) -> Result<Option<String>, String> {
        match Self::entry(name)?.get_password() {
            Ok(value) => Ok(Some(value)),
            Err(keyring::Error::NoEntry) => Ok(None),
            Err(e) => Err(e.to_string()),
        }
    }

    fn set(&self, name: SecretName, value: &str) -> Result<(), String> {
        Self::entry(name)?
            .set_password(value)
            .map_err(|e| e.to_string())
    }

    fn delete(&self, name: SecretName) -> Result<(), String> {
        match Self::entry(name)?.delete_credential() {
            Ok(()) | Err(keyring::Error::NoEntry) => Ok(()),
            Err(e) => Err(e.to_string()),
        }
    }
}

/// Secrets in memory, for tests.
#[cfg(test)]
#[derive(Default)]
pub struct MemoryStore(Mutex<HashMap<SecretName, String>>);

#[cfg(test)]
impl SecretStore for MemoryStore {
    fn get(&self, name: SecretName) -> Result<Option<String>, String> {
        Ok(self.0.lock().unwrap().get(&name).cloned())
    }

    fn set(&self, name: SecretName, value: &str) -> Result<(), String> {
        self.0.lock().unwrap().insert(name, value.to_string());
        Ok(())
    }

    fn delete(&self, name: SecretName) -> Result<(), String> {
        self.0.lock().unwrap().remove(&name);
        Ok(())
    }
}

/// The app's secret store, kept as Tauri state.
pub struct Secrets(pub Box<dyn SecretStore>);

impl Secrets {
    pub fn credential_manager() -> Self {
        Secrets(Box::new(CredentialManager))
    }
}

/// What the UI may see of a secret: whether it's set, and its last 4 characters.
pub fn last4(secret: &str) -> String {
    let chars: Vec<char> = secret.chars().collect();
    let start = chars.len().saturating_sub(4);
    chars[start..].iter().collect()
}

#[cfg(test)]
#[path = "tests/secrets_tests.rs"]
mod tests;
