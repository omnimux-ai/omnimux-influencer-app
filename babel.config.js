'use strict';

module.exports = function (api) {
  api.cache(true);
  return {
    presets: ['babel-preset-expo'],
    plugins: [require('./scripts/babel/lucide-direct-import.cjs')],
  };
};
