# Prices are stored VAT-inclusive; VAT is extracted per line

EU consumer prices must be shown including VAT and menus are written that way, so a Dish's price is stored as a Gross Price. VAT is extracted per sold line (`net = round(gross / (1 + rate), 2)`, midpoint away from zero) and the line's net, VAT and gross are stored on it; document totals are sums of lines, so they always reconcile with the VAT breakdown. Every cost and margin figure uses Net Price. Money is `decimal` with two places in one restaurant-wide currency (EUR in the demo); a `Money` value type keeps arithmetic and rounding in one place.

## Consequences

- Changing a VAT rate changes the Net Price of existing Dishes, not their menu price. That is what a restaurant expects: the menu price stays, the margin moves.
