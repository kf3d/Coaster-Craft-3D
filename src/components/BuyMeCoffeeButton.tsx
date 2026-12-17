import React from 'react';

function buildBmcHtml(scale: number): string {
  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <base target="_blank" />
    <style>
      html, body {
        margin: 0;
        padding: 0;
        background: transparent;
        overflow: hidden;
        display: flex;
        align-items: center;
        justify-content: center;
        height: 100%;
      }
      .bmc-btn-container {
        transform: scale(${scale});
        transform-origin: center center;
        display: inline-flex;
        align-items: center;
        justify-content: center;
      }
      .bmc-btn {
        white-space: nowrap !important;
      }
    </style>
  </head>
  <body>
    <script
      type="text/javascript"
      src="https://cdnjs.buymeacoffee.com/1.0.0/button.prod.min.js"
      data-name="bmc-button"
      data-slug="kevin_b"
      data-color="#FFDD00"
      data-emoji=""
      data-font="Cookie"
      data-text="Buy me a coffee"
      data-outline-color="#000000"
      data-font-color="#000000"
      data-coffee-color="#ffffff"
    ></script>
  </body>
</html>`;
}

const COMPACT_HTML = buildBmcHtml(0.62);
const FULL_HTML = buildBmcHtml(0.8);

interface BuyMeCoffeeButtonProps {
  compact?: boolean;
}

export const BuyMeCoffeeButton: React.FC<BuyMeCoffeeButtonProps> = ({
  compact = true,
}) => {
  return (
    <iframe
      title="Buy me a coffee"
      srcDoc={compact ? COMPACT_HTML : FULL_HTML}
      scrolling="no"
      className={
        compact
          ? 'h-10 w-[142px] border-0 bg-transparent overflow-hidden shrink-0'
          : 'h-12 w-[184px] border-0 bg-transparent overflow-hidden shrink-0'
      }
      sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
    />
  );
};
