# Every sold line stores its Dish Cost at the moment of sale

Ingredient prices change weekly, so recomputing past Food Cost % from today's prices would rewrite history. Every Order line, Bill line and Quote line stores a Cost Snapshot: the Dish Cost calculated from the Price History effective at the time of sale. Reports read the snapshot and never recompute it: Food Cost % and menu engineering over a period use the snapshots of that period's sales, so they show the margin actually earned. Current Dish Cost, used for Margin Alerts and the costing screens, is calculated on demand from the effective prices.

## Considered Options

- **Recompute from Price History at report time.** Gives the same numbers only if Recipes never change. Recipes do change, so the snapshot is the only honest record.
