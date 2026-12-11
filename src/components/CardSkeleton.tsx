import styles from "./CardSkeleton.module.css";

/**
 * A loading placeholder shaped like a result card: the time and a pill on the top row, the
 * activity's circle and name, the centre and room, and (with `button`) Enroll's bar. Grey
 * shapes on a white card, with the light band sweeping over them (`shimmer`), so loading
 * turns into cards rather than grey boxes swapping for them. Decorative: the list around
 * it says it's loading.
 */
export function CardSkeleton({ button = false }: { button?: boolean }) {
  return (
    <div className={`${styles.card} shimmer`} aria-hidden="true">
      <div className={styles.top}>
        <span className={`${styles.bar} ${styles.time}`} />
        <span className={`${styles.bar} ${styles.pill}`} />
      </div>
      <div className={styles.row}>
        <span className={styles.circle} />
        <span className={`${styles.bar} ${styles.title}`} />
      </div>
      <div className={styles.row}>
        <span className={styles.pin} />
        <span className={`${styles.bar} ${styles.centre}`} />
      </div>
      <span className={`${styles.bar} ${styles.room}`} />
      {button && <span className={styles.button} />}
    </div>
  );
}
