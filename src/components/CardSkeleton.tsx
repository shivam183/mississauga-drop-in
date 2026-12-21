import styles from "./CardSkeleton.module.css";

/**
 * A loading placeholder shaped like a session card: the time, the activity's circle and
 * name with the ages pill, the centre and room, and (with `button`) Enroll's bar. Grey
 * shapes on a white card, with the light band sweeping over them (`shimmer`), so loading
 * turns into cards rather than grey boxes swapping for them. Decorative: the list around
 * it says it's loading.
 */
export function CardSkeleton({ button = false }: { button?: boolean }) {
  return (
    <div className={`${styles.card} shimmer`} aria-hidden="true">
      <div className={styles.grid}>
        <span className={`${styles.bar} ${styles.time}`} />
        <div className={styles.row}>
          <span className={styles.circle} />
          <span className={`${styles.bar} ${styles.title}`} />
          <span className={`${styles.bar} ${styles.pill}`} />
        </div>
        <div className={styles.place}>
          <span className={`${styles.bar} ${styles.centre}`} />
          <span className={`${styles.bar} ${styles.room}`} />
        </div>
        {button && <span className={styles.button} />}
      </div>
    </div>
  );
}
