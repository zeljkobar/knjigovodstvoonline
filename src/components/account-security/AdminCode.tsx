import styles from "./security.module.css";

export function AdminCode({ disabled = false }: { disabled?: boolean }) {
  return <label className={styles.adminCode} title="Za svaku radnju unesi novi šestocifreni kod iz aplikacije Authenticator.">
    <span>Authenticator</span>
    <input type="text" name="admin_otp" aria-label="Novi kod iz aplikacije Authenticator"
      inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6}
      placeholder="Novi kod" required disabled={disabled} />
  </label>;
}
