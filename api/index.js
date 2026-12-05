import worker from '../dist/server/index.js';

export default {
  async fetch(request) {
    return worker.fetch(request, process.env);
  }
};
