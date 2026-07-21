export const logger = {
  info(message: string, context?: Record<string, unknown>) {
    console.info(context ? `${message} ${JSON.stringify(context)}` : message);
  },
  warn(message: string, context?: Record<string, unknown>) {
    console.warn(context ? `${message} ${JSON.stringify(context)}` : message);
  },
  error(message: string, context?: Record<string, unknown>) {
    console.error(context ? `${message} ${JSON.stringify(context)}` : message);
  }
};
