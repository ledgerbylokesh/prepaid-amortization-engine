# Prepaid amortization engine

You paid for a subscription in advance. How much belongs in this month’s expense, and what should stay on the balance sheet? This little TypeScript library works that out from the coverage dates and shows the journal it would produce.

## Try it

Use Node.js 24. The demo runs with checked-in fixtures and works without a Microsoft account.

```sh
git clone https://github.com/ledgerbylokesh/prepaid-amortization-engine.git
cd prepaid-amortization-engine
npm ci
npm test
npm run demo
```

Open the demo output and look for `FIC-A|SCHED-1`. It starts with a fictional INR 900.00 invoice, recognizes INR 300.00 at the April cutoff, and leaves INR 600.00 prepaid. The preview includes a balanced journal and a month-by-month forecast.

## Use it in your own code

Start with `calculatePrepaid` for a preview. Use `createSimulation` to see what happens when a period is closed, an approval is missing, or the same schedule is processed twice.

## Scope and further reading

This is a calendar-day model. Tax, foreign exchange, credit notes, and company-specific posting policies need their own rules. The preview never posts a journal. Optional Microsoft adapters use read-only requests and need a licensed sandbox, your own configuration, and separate validation. The examples have only been tested locally.

- [Business rules and implementation guide](docs/implementation.md)
- [Optional Microsoft and Power Automate setup](docs/integrations.md)
- [Contributing](CONTRIBUTING.md)
- [Reporting a security issue](SECURITY.md)

## On lokeshbudhrani.com

- [Try the prepaid demo](https://lokeshbudhrani.com/projects/prepaid-expense-amortization/#demo)
- [Read the prepaid article](https://lokeshbudhrani.com/blog/prepaid-management-power-automate-d365/)

The original code is [MIT licensed](LICENSE). The [fictional datasets](DATA-LICENSE.md) use CC0 1.0.
