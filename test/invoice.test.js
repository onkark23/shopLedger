var test = require('node:test');
var assert = require('node:assert/strict');
var invoice = require('../lib/invoice');
var pricing = require('../lib/pricing');

// Synthetic order snapshots: GST comes from HSN when gstRate is absent.
// These fixtures never load the persistent database.
function item(id, price, qty, hsn) {
  return { id: id, name: 'Item ' + id, sku: 'SKU-' + id,
    price: price, qty: qty, hsn: hsn, gstRate: undefined };
}

var cases = [
  { id: 1001, coupon: '', items: [item(1, 200, 2, '1006'), item(2, 100, 2, '0405')],
    current: [600, 0, 44, 22, 22, 644], checkout: [600, 0, 44, 22, 22, 644],
    rates: [5, 12], taxes: [20, 24] },
  { id: 1002, coupon: 'SAVE10', items: [item(1, 200, 2, '1006'), item(2, 100, 2, '0405')],
    current: [600, 60, 39.6, 19.8, 19.8, 579.6], checkout: [600, 60, 39.6, 19.8, 19.8, 579.6],
    rates: [5, 12], taxes: [18, 21.6] },
  { id: 1004, coupon: 'SAVE10', items: [item(1, 180, 8, '1006'), item(2, 400, 2, '0405')],
    current: [2240, 150, 156.75, 78.38, 78.37, 2246.75],
    checkout: [2240, 150, 156.75, 78.38, 78.37, 2246.75],
    rates: [5, 12], taxes: [67.18, 89.57] },
  { id: 1008, coupon: '', items: [item(3, 250, 2, '0902'), item(4, 300, 1, '0901')],
    current: [800, 0, 144, 72, 72, 944], checkout: [800, 0, 144, 72, 72, 944],
    rates: [18, 18], taxes: [90, 54] }
];

function figures(calc) {
  return [calc.subtotal, calc.discount, calc.tax, calc.cgst, calc.sgst, calc.total];
}

cases.forEach(function (order) {
  test('CURRENT BEHAVIOUR: #' + order.id + ' invoice figures and GST rows', function () {
    var billed = pricing.computeTotals(order.items, order.coupon);
    var printed = invoice.computeInvoiceFigures(order);
    assert.deepEqual(figures(billed), order.checkout);
    assert.deepEqual(figures(printed), order.current);
    assert.deepEqual(printed.rows, order.items.map(function (it, index) {
      return { name: it.name, sku: it.sku, hsn: it.hsn, qty: it.qty, price: it.price,
        gstPercent: order.rates[index], line: it.price * it.qty, lineTax: order.taxes[index] };
    }));
  });
});

test('Invoice matches checkout totals and discounted per-line HSN GST', function () {
  cases.forEach(function (order) {
    var billed = pricing.computeTotals(order.items, order.coupon);
    var printed = invoice.computeInvoiceFigures(order);
    assert.deepEqual(figures(printed), order.checkout, 'order #' + order.id);
    assert.deepEqual(figures(printed), figures(billed));
    printed.rows.forEach(function (row, index) {
      assert.equal(row.gstPercent, billed.lines[index].gstPercent);
      assert.equal(row.lineTax, billed.lines[index].tax);
      assert.equal(row.line, billed.lines[index].gross);
      assert.equal(row.hsn, order.items[index].hsn);
    });
    var html = invoice.render(Object.assign({}, order, { total: billed.total }));
    assert.ok(html.includes('₹' + billed.total.toFixed(2)));
    assert.ok(!html.includes('Accountant Reconciliation Notice:'));
  });
});
