# Refunds

What a parcel looks like in the database:

```js
{ id, sentAt, deliveredAt, shipping, items: [{ sku, price, quantity }], customer: { id, email, language, iban } }
```

1. A customer can ask until 14 days after the delivery. The 14th day counts.
2. A late parcel gives back the shipping. A broken one gives back everything that was paid, with the shipping.
3. A lost parcel counts as broken. It was never delivered, so `deliveredAt` is `null`, and people can ask until 60 days after it was sent.
4. Nobody gets back more than they paid, however many times they ask. A refund is `pending` until the bank confirms it, which takes about two days, and `paid` afterwards.
5. A refund of more than 200 € needs the yes of a second person.
6. The audit log gets its line before any money moves. The tax office checks this.
7. Bank details are never written into a log.
8. The customer gets a message in their own language when the money is on its way.

The bank has no memory: the same transfer sent twice is paid twice, unless both have the same `key`. It answers slowly on the first of a month.
