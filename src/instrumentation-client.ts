// Dev only: React's dev timing logs a thrown notFound() with a negative end time, which Firefox
// rejects ("Performance.measure: Given attribute end cannot be negative") on every not-found page.
// shortcut: drops just that one error, remove once React guards it (still there in Next 16.5.1).
if (process.env.NODE_ENV === "development") {
  const measure = performance.measure.bind(performance);
  performance.measure = (...args: Parameters<Performance["measure"]>) => {
    try {
      return measure(...args);
    } catch (error) {
      if (error instanceof TypeError && /cannot be negative/.test(error.message)) {
        return undefined as unknown as PerformanceMeasure;
      }
      throw error;
    }
  };
}
