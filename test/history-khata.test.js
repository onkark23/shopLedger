var test = require('node:test');
var assert = require('node:assert/strict');
var dates = require('../lib/dates');
var orders = require('../lib/orders');
var ledger = require('../lib/ledger');

// Isolated fixtures only: never load the persistent database or start the app.
function history() {
  return { orders: [
    { id: 1004, date: '30/01/2022', customer: 'Wholesale', coupon: 'SAVE10', status: 'completed' },
    { id: 1001, date: '28/12/2021', customer: 'Meera', status: 'completed' },
    { id: 1008, date: '15/03/2022', customer: 'Walk-in', status: 'completed' },
    { id: 1007, date: '04/03/2022', customer: 'Wholesale', status: 'pending' }
  ] };
}

function ids(db, filters) {
  return orders.list(db, filters).map(function (o) { return o.id; });
}

function khata() {
  return { nextSettlementId: 505, settlements: [], customers: [
    { id: 1, name: 'Synthetic customer', openingBalance: 450,
      totalBilled: 1982.01, totalSettled: 1200, balance: 1232.01 }
  ] };
}

test('date keys are chronological for Indian and HTML date formats', function () {
  assert.equal(dates.normalizeDateKey('28/12/2021'), '2021-12-28');
  assert.equal(dates.normalizeDateKey('2022-03-15'), '2022-03-15');
  assert.equal(dates.normalizeDateKey(' 4/3/2022 '), '2022-03-04');
  assert.equal(dates.normalizeDateKey('29/02/2024'), '2024-02-29');
  ['', 'nonsense', '31/02/2022', '29/02/2023', '2022-13-01'].forEach(function (s) {
    assert.equal(dates.normalizeDateKey(s), '');
  });
});

test('fiscal years still work for both formats across the April boundary', function () {
  assert.equal(dates.getFiscalYear('31/03/2022'), 'FY21-22');
  assert.equal(dates.getFiscalYear('2022-04-01'), 'FY22-23');
});

test('history is newest first across months and years without mutating saved orders', function () {
  var db = history();
  var before = JSON.stringify(db);
  assert.deepEqual(ids(db), [1008, 1007, 1004, 1001]);
  assert.equal(JSON.stringify(db), before);
});

test('date filters are inclusive and support one-sided and mixed-format ranges', function () {
  var db = history();
  assert.deepEqual(ids(db, { from: '2022-01-30', to: '2022-03-04' }), [1007, 1004]);
  assert.deepEqual(ids(db, { from: '28/12/2021', to: '30/01/2022' }), [1004, 1001]);
  assert.deepEqual(ids(db, { from: '2022-03-04' }), [1008, 1007]);
  assert.deepEqual(ids(db, { to: '2022-01-30' }), [1004, 1001]);
  assert.deepEqual(ids(db, { from: '2022-03-15', to: '2022-03-04' }), []);
});

test('search and status filters remain compatible with date filtering', function () {
  assert.deepEqual(ids(history(), { search: 'WHOLESALE', from: '2022-01-01' }), [1007, 1004]);
  assert.deepEqual(ids(history(), { search: 'save10', status: 'completed' }), [1004]);
  assert.deepEqual(ids(history(), { status: 'pending' }), [1007]);
});

test('equal dates compare equally; invalid dates sort last and cannot match a range', function () {
  var db = history();
  db.orders.push({ id: 1009, date: '2022-03-15' }, { id: 1010, date: 'bad date' });
  assert.deepEqual(ids(db).slice(0, 2), [1008, 1009]);
  assert.equal(ids(db).pop(), 1010);
  assert.deepEqual(ids(db, { to: '2022-03-15' }), [1008, 1009, 1007, 1004, 1001]);
  assert.deepEqual(ids(db, { from: 'invalid' }), []);
});

test('numeric and string settlements add numerically: 1200 + 500 = 1700, due 732.01', function () {
  [500, '500'].forEach(function (amount) {
    var db = khata();
    var result = ledger.recordSettlement(db, '1', amount, 'upi', 'Synthetic payment');
    assert.equal(result.ok, true);
    assert.equal(result.customer.totalSettled, 1700);
    assert.equal(result.customer.balance, 732.01);
    assert.equal(result.settlement.amount, 500);
    assert.equal(result.settlement.id, 505);
    assert.equal(db.nextSettlementId, 506);
    assert.equal(db.settlements.length, 1);
    assert.equal(ledger.listCustomers(db)[0].balance, 732.01);
  });
});

test('successive decimal payments keep currency totals rounded', function () {
  var db = khata();
  ledger.recordSettlement(db, 1, '0.10');
  ledger.recordSettlement(db, 1, 0.20);
  assert.equal(db.customers[0].totalSettled, 1200.30);
  assert.equal(db.customers[0].balance, 1231.71);
});

test('invalid settlements fail without changing balances, entries, or counters', function () {
  [0, -1, '', ' ', 'bad', NaN, Infinity, 'Infinity', Number.MAX_VALUE, null, undefined, true, [], {}, 0.001].forEach(function (amount) {
    var db = khata();
    var before = JSON.stringify(db);
    assert.equal(ledger.recordSettlement(db, 1, amount).ok, false, String(amount));
    assert.equal(JSON.stringify(db), before);
  });
  var db = khata();
  var before = JSON.stringify(db);
  assert.equal(ledger.recordSettlement(db, 999, '500').ok, false);
  assert.equal(JSON.stringify(db), before);
});
