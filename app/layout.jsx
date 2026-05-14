// app/layout.jsx
export const metadata = {
  title: 'InferPay — Pay-per-inference AI on Arc',
  description: 'AI agent that charges USDC per inference, settled on Arc testnet via Circle',
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <head>
        <meta charSet="UTF-8" />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
      </head>
      <body style={{ margin: 0, padding: 0 }}>{children}</body>
    </html>
  );
}
