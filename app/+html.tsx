import { ScrollViewStyleReset } from 'expo-router/html';
import type { PropsWithChildren } from 'react';
import { getAppEdition, getWebOrigin } from '@/config/env';

const ROOT_CSS = `
html, body, #root {
  height: 100%;
  background-color: #09090B;
  color: #FAFAFA;
  margin: 0;
  padding: 0;
}
body {
  overscroll-behavior-y: none;
  -webkit-tap-highlight-color: transparent;
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}
`;

export default function RootHtml({ children }: PropsWithChildren) {
  const edition = getAppEdition();
  const isGlobal = edition === 'global';
  const webOrigin = getWebOrigin();
  return (
    <html lang={isGlobal ? 'en' : 'zh-CN'}>
      <head>
        <meta charSet="utf-8" />
        <meta httpEquiv="X-UA-Compatible" content="IE=edge" />
        <meta
          name="viewport"
          content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover"
        />
        <title>{isGlobal ? 'Starmiro' : '创造她'}</title>
        <meta name="theme-color" content="#09090B" />
        <link rel="canonical" href={webOrigin} />
        <ScrollViewStyleReset />
        <style dangerouslySetInnerHTML={{ __html: ROOT_CSS }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
