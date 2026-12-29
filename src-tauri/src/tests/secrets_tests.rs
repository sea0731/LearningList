use super::*;

#[test]
fn shows_only_the_last_four_characters() {
    assert_eq!(last4("AIzaSyD-abcd1234"), "1234");
    assert_eq!(last4("abc"), "abc");
    assert_eq!(last4(""), "");
    assert_eq!(last4("ééééxyz€"), "xyz€");
}

#[test]
fn memory_store_saves_reads_and_deletes() {
    let store = MemoryStore::default();
    assert_eq!(store.get(SecretName::GeminiApiKey).unwrap(), None);
    store.set(SecretName::GeminiApiKey, "key-1").unwrap();
    store.set(SecretName::GeminiApiKey, "key-2").unwrap();
    assert_eq!(
        store.get(SecretName::GeminiApiKey).unwrap().as_deref(),
        Some("key-2")
    );
    store.delete(SecretName::GeminiApiKey).unwrap();
    store.delete(SecretName::GeminiApiKey).unwrap(); // deleting twice is fine
    assert_eq!(store.get(SecretName::GeminiApiKey).unwrap(), None);
}

/// Uses the real Windows Credential Manager under a test-only name; run with
/// `cargo test -- --ignored`.
#[test]
#[ignore]
fn credential_manager_round_trip() {
    let entry = keyring::Entry::new(SERVICE, "test-only").unwrap();
    entry.set_password("secret-value").unwrap();
    assert_eq!(entry.get_password().unwrap(), "secret-value");
    entry.delete_credential().unwrap();
    assert!(matches!(entry.get_password(), Err(keyring::Error::NoEntry)));
}
