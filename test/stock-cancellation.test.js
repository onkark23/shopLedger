var test = require('node:test');
var assert = require('node:assert/strict');
var inventory = require('../lib/inventory');
var orders = require('../lib/orders');

// Synthetic, in-memory fixtures only. No persistent database or HTTP writes.
function products() {
  return [
    { id: 6, name: 'Synthetic ghee', stock: 1, reserved: 0 },
    { id: 11, name: 'Synthetic chilli powder', stock: 4, reserved: 3 }
  ];
}

test('the last sellable unit can be sold, including when other units are reserved', function () {
  products().forEach(function (p) {
    var items = [{ id: p.id, qty: 1 }];
    assert.equal(inventory.getSellableStock(p), 1);
    assert.equal(inventory.check([p], items).ok, true);
    var reserved = p.reserved;
    inventory.reserve([p], items);
    assert.equal(p.stock, reserved);
    assert.equal(p.reserved, reserved);
    assert.equal(inventory.getSellableStock(p), 0);
    assert.equal(inventory.check([p], items).ok, false);
  });
});

test('quantities above sellable stock and unknown products are rejected without mutation', function () {
  var list = products();
  var before = JSON.stringify(list);
  assert.equal(inventory.check(list, [{ id: 11, qty: 2 }]).ok, false);
  assert.equal(inventory.check(list, [{ id: 999, qty: 1 }]).ok, false);
  assert.equal(JSON.stringify(list), before);
});

test('duplicate lines share a single sellable stock limit', function () {
  var p = { id: 6, name: 'Synthetic item', stock: 5, reserved: 2 };
  assert.equal(inventory.check([p], [{ id: 6, qty: 1 }, { id: '6', qty: 2 }]).ok, true);
  assert.equal(inventory.check([p], [{ id: 6, qty: 2 }, { id: '6', qty: 2 }]).ok, false);
});

test('invalid quantities cannot pass a stock check', function () {
  [0, -1, 1.5, NaN, Infinity, 'bad', null, true].forEach(function (qty) {
    assert.equal(inventory.check(products(), [{ id: 6, qty: qty }]).ok, false, String(qty));
  });
});

test('release reverses physical stock deductions using saved item id and preserves reservations', function () {
  var list = products();
  var before = JSON.stringify(list);
  var items = [{ id: 6, qty: 1 }, { id: 11, qty: 1 }];
  inventory.reserve(list, items);
  inventory.release(list, items);
  assert.equal(JSON.stringify(list), before);
});

function cancellation(status, paymentMode) {
  return {
    products: [
      { id: 6, name: 'Synthetic ghee', stock: 1, reserved: 0 },
      { id: 4, name: 'Synthetic oil', stock: 22, reserved: 4 }
    ],
    customers: [{ id: 4, openingBalance: 1200, totalBilled: 1407, totalSettled: 1000, balance: 1607 }],
    orders: [{ id: 1007, status: status, paymentMode: paymentMode, customerId: 4,
      total: 1407, items: [{ id: 6, qty: 2 }, { id: 4, qty: 2 }] }]
  };
}

test('cancelling pending #1007 restores both products and reverses Khata exactly once', function () {
  var db = cancellation('pending', 'khata');
  var result = orders.cancel(db, '1007', 'Synthetic cancellation');
  assert.equal(result.ok, true);
  assert.equal(result.order.status, 'cancelled');
  assert.equal(result.order.cancelReason, 'Synthetic cancellation');
  assert.match(result.order.cancelledAt, /^\d{2}\/\d{2}\/\d{4}$/);
  assert.deepEqual(db.products.map(function (p) { return [p.stock, p.reserved]; }), [[3, 0], [24, 4]]);
  assert.equal(db.customers[0].totalBilled, 0);
  assert.equal(db.customers[0].balance, 200);
  assert.equal(db.customers[0].totalSettled, 1000);
  var after = JSON.stringify(db);
  assert.equal(orders.cancel(db, 1007).ok, false);
  assert.equal(JSON.stringify(db), after);
});

test('cancelling a completed cash order restores stock without changing Khata', function () {
  var db = cancellation('completed', 'cash');
  var customerBefore = JSON.stringify(db.customers);
  assert.equal(orders.cancel(db, 1007).ok, true);
  assert.deepEqual(db.products.map(function (p) { return [p.stock, p.reserved]; }), [[3, 0], [24, 4]]);
  assert.equal(JSON.stringify(db.customers), customerBefore);
});

test('missing or already-cancelled orders do not change stock or customer balances', function () {
  var db = cancellation('cancelled', 'khata');
  var before = JSON.stringify(db);
  assert.equal(orders.cancel(db, 1007).ok, false);
  assert.equal(orders.cancel(db, 9999).ok, false);
  assert.equal(JSON.stringify(db), before);
});
