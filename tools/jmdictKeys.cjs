const crypto = require("node:crypto");
function uuid(key) {
  const b = crypto
    .createHash("sha1")
    .update(Buffer.from("0e5021e88a5247d896c10f23c7f38490", "hex"))
    .update(key)
    .digest()
    .subarray(0, 16);
  b[6] = (b[6] & 15) | 80;
  b[8] = (b[8] & 63) | 128;
  return b
    .toString("hex")
    .replace(/(.{8})(.{4})(.{4})(.{4})(.*)/, "$1-$2-$3-$4-$5");
}
const values = (s, k) =>
  [...s.matchAll(new RegExp("<" + k + ">(.*?)</" + k + ">", "gs"))].map(
    (m) => m[1],
  );
module.exports = { uuid, values };
