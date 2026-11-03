# Payments are simulated behind a seam; email is real SMTP to Mailpit

Deposits, Orders and catering payments go through an `IPaymentProvider` whose only adapter is a simulated provider: it creates a payment, sends the guest to a local pay page that approves or declines it, and confirms it the way a real provider's webhook would. No real money can move. A real provider would be a second adapter at the same seam. Email, by contrast, is sent over real SMTP to a Mailpit container started by Aspire, so the sending path is production code and every message can be read in Mailpit's inbox.
