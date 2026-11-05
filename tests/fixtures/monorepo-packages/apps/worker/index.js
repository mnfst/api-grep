const { getJson } = require("@lantern/http");

module.exports = async function sweep() {
  return getJson("/lamps/stale");
};
