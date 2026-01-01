// Artillery processor for generating test data
module.exports = {
  $randomString,
  $randomNumber,
  $pickOne,
  $uuid,
};

function $randomString(length = 10) {
  return Math.random().toString(36).substring(2, 2 + length);
}

function $randomNumber(min, max) {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function $pickOne(array) {
  return array[Math.floor(Math.random() * array.length)];
}

function $uuid() {
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, function(c) {
    const r = Math.random() * 16 | 0;
    const v = c === 'x' ? r : (r & 0x3 | 0x8);
    return v.toString(16);
  });
}
