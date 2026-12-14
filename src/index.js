// Робота № 10: демонстраційні масиви роботи № 9 замінено запитами до D1.
import { handleApi } from './d1-api.js';

export default {
  async fetch(request, env) {
    return handleApi(request, env);
  },
};
