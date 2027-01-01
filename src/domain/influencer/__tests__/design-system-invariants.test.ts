import { describe, expect, it } from 'bun:test';
import ts from 'typescript';
import { EN_MESSAGES } from '../../../i18n/en';
import { ZH_CN_MESSAGES } from '../../../i18n/zh-CN';
import { extractTemplatePlaceholders } from '../locale';

interface BunRuntime {
  file: (u: URL) => { text: () => Promise<string> };
  fileURLToPath: (u: URL) => string;
  Glob: new (pattern: string) => {
    scanSync: (opts: { cwd: string }) => Iterable<string>;
  };
}

const bunRuntime = (globalThis as unknown as { Bun: BunRuntime }).Bun;
const REPO_ROOT_URL = new URL('../../../../', import.meta.url);
const REPO_ROOT_PATH = bunRuntime.fileURLToPath(REPO_ROOT_URL);

const HEX_COLOR_RE = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{4}|[0-9a-fA-F]{6}|[0-9a-fA-F]{8})$/;
const CJK_RE = /[\u3400-\u9fff\uf900-\ufaff]/;

function findCjkViolations(relPath: string, content: string): string[] {
  const sf = parseSource(relPath, content);
  const violations: string[] = [];

  const visit = (node: ts.Node): void => {
    if (
      ts.isStringLiteral(node) ||
      ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node) ||
      ts.isJsxText(node)
    ) {
      if (CJK_RE.test(node.text)) {
        violations.push(`${relPath}:${lineOf(sf, node)}: ${node.text.trim().slice(0, 40)}`);
      }
    }
    ts.forEachChild(node, visit);
  };

  visit(sf);
  return violations;
}

function readRepoText(relPath: string): Promise<string> {
  return bunRuntime.file(new URL(relPath, REPO_ROOT_URL)).text();
}

function scanRepoFiles(pattern: string): string[] {
  return Array.from(new bunRuntime.Glob(pattern).scanSync({ cwd: REPO_ROOT_PATH })).sort();
}

function parseSource(relPath: string, content: string): ts.SourceFile {
  const kind = relPath.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  return ts.createSourceFile(relPath, content, ts.ScriptTarget.Latest, true, kind);
}

function lineOf(sf: ts.SourceFile, node: ts.Node): number {
  return sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
}

function findMiddleDotOrStarViolations(relPath: string, content: string): string[] {
  const sf = parseSource(relPath, content);
  const violations: string[] = [];

  const visit = (node: ts.Node): void => {
    if (
      ts.isStringLiteral(node) ||
      ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node) ||
      ts.isJsxText(node)
    ) {
      if (node.text.includes('·') || node.text.includes('✦')) {
        violations.push(`${relPath}:${lineOf(sf, node)}`);
      }
    }
    ts.forEachChild(node, visit);
  };

  visit(sf);
  return violations;
}

function findAlertAlertViolations(relPath: string, content: string): string[] {
  const sf = parseSource(relPath, content);
  const violations: string[] = [];

  const visit = (node: ts.Node): void => {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      ts.isIdentifier(node.expression.expression) &&
      node.expression.expression.text === 'Alert' &&
      node.expression.name.text === 'alert'
    ) {
      violations.push(`${relPath}:${lineOf(sf, node)}`);
    }
    ts.forEachChild(node, visit);
  };

  visit(sf);
  return violations;
}

function findTextInputFontSizeViolations(relPath: string, content: string): string[] {
  if (!content.includes('TextInput')) return [];
  const sf = parseSource(relPath, content);
  const styleFontSizes = new Map<string, number>();

  const collectStyles = (node: ts.Node): void => {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      ts.isIdentifier(node.expression.expression) &&
      node.expression.expression.text === 'StyleSheet' &&
      node.expression.name.text === 'create' &&
      node.arguments[0] &&
      ts.isObjectLiteralExpression(node.arguments[0])
    ) {
      for (const prop of node.arguments[0].properties) {
        if (
          ts.isPropertyAssignment(prop) &&
          (ts.isIdentifier(prop.name) || ts.isStringLiteral(prop.name)) &&
          ts.isObjectLiteralExpression(prop.initializer)
        ) {
          for (const sp of prop.initializer.properties) {
            if (
              ts.isPropertyAssignment(sp) &&
              ts.isIdentifier(sp.name) &&
              sp.name.text === 'fontSize' &&
              ts.isNumericLiteral(sp.initializer)
            ) {
              styleFontSizes.set(prop.name.text, Number(sp.initializer.text));
            }
          }
        }
      }
    }
    ts.forEachChild(node, collectStyles);
  };

  collectStyles(sf);

  const violations: string[] = [];

  const inspectJsx = (node: ts.Node): void => {
    if (
      (ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) &&
      ts.isIdentifier(node.tagName) &&
      node.tagName.text === 'TextInput'
    ) {
      const styleAttr = node.attributes.properties.find(
        (p): p is ts.JsxAttribute =>
          ts.isJsxAttribute(p) && ts.isIdentifier(p.name) && p.name.text === 'style',
      );
      const resolvedSizes: number[] = [];

      const extractFromExpr = (expr: ts.Expression): void => {
        if (ts.isParenthesizedExpression(expr)) {
          extractFromExpr(expr.expression);
        } else if (
          ts.isPropertyAccessExpression(expr) &&
          ts.isIdentifier(expr.expression) &&
          expr.expression.text === 'styles'
        ) {
          const size = styleFontSizes.get(expr.name.text);
          if (size !== undefined) resolvedSizes.push(size);
        } else if (ts.isObjectLiteralExpression(expr)) {
          for (const sp of expr.properties) {
            if (
              ts.isPropertyAssignment(sp) &&
              ts.isIdentifier(sp.name) &&
              sp.name.text === 'fontSize' &&
              ts.isNumericLiteral(sp.initializer)
            ) {
              resolvedSizes.push(Number(sp.initializer.text));
            }
          }
        } else if (ts.isArrayLiteralExpression(expr)) {
          for (const el of expr.elements) {
            if (ts.isExpression(el)) extractFromExpr(el);
          }
        } else if (ts.isBinaryExpression(expr)) {
          extractFromExpr(expr.right);
        } else if (ts.isConditionalExpression(expr)) {
          extractFromExpr(expr.whenTrue);
          extractFromExpr(expr.whenFalse);
        }
      };

      if (
        styleAttr?.initializer &&
        ts.isJsxExpression(styleAttr.initializer) &&
        styleAttr.initializer.expression
      ) {
        extractFromExpr(styleAttr.initializer.expression);
      }

      if (resolvedSizes.length === 0 || resolvedSizes.some((size) => size < 16)) {
        violations.push(`${relPath}:${lineOf(sf, node)} sizes=${JSON.stringify(resolvedSizes)}`);
      }
    }
    ts.forEachChild(node, inspectJsx);
  };

  inspectJsx(sf);
  return violations;
}

function findAnimatedGlassViolations(relPath: string, content: string): string[] {
  if (!content.includes('GlassSurface')) return [];
  const sf = parseSource(relPath, content);
  const violations: string[] = [];

  const opensAnimatedOpacityScope = (
    el: ts.JsxOpeningElement | ts.JsxSelfClosingElement,
  ): boolean => {
    const tagText = el.tagName.getText(sf);
    if (tagText.startsWith('Animated.')) {
      const styleAttr = el.attributes.properties.find(
        (p): p is ts.JsxAttribute =>
          ts.isJsxAttribute(p) && ts.isIdentifier(p.name) && p.name.text === 'style',
      );
      return Boolean(styleAttr && /\bopacity\b/.test(styleAttr.getText(sf)));
    }
    if (tagText === 'Modal') {
      const animAttr = el.attributes.properties.find(
        (p): p is ts.JsxAttribute =>
          ts.isJsxAttribute(p) && ts.isIdentifier(p.name) && p.name.text === 'animationType',
      );
      return Boolean(animAttr && /['"]fade['"]/.test(animAttr.getText(sf)));
    }
    return false;
  };

  const hasExplicitAllowLiquidGlassFalse = (
    el: ts.JsxOpeningElement | ts.JsxSelfClosingElement,
  ): boolean => {
    const allowAttr = el.attributes.properties.find(
      (p): p is ts.JsxAttribute =>
        ts.isJsxAttribute(p) && ts.isIdentifier(p.name) && p.name.text === 'allowLiquidGlass',
    );
    return Boolean(
      allowAttr?.initializer &&
        ts.isJsxExpression(allowAttr.initializer) &&
        allowAttr.initializer.expression?.kind === ts.SyntaxKind.FalseKeyword,
    );
  };

  const visit = (node: ts.Node, inAnimatedOpacity: boolean): void => {
    let nextInAnimatedOpacity = inAnimatedOpacity;
    if (ts.isJsxElement(node) && opensAnimatedOpacityScope(node.openingElement)) {
      nextInAnimatedOpacity = true;
    }

    if (
      (ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) &&
      ts.isIdentifier(node.tagName) &&
      node.tagName.text === 'GlassSurface' &&
      nextInAnimatedOpacity &&
      !hasExplicitAllowLiquidGlassFalse(node)
    ) {
      violations.push(`${relPath}:${lineOf(sf, node)}`);
    }

    ts.forEachChild(node, (child) => visit(child, nextInAnimatedOpacity));
  };

  visit(sf, false);
  return violations;
}

function findHexColorViolations(
  relPath: string,
  content: string,
  baselineAllowedHex: readonly string[] = [],
): string[] {
  const sf = parseSource(relPath, content);
  const remainingBaseline = [...baselineAllowedHex];
  const violations: string[] = [];

  const visit = (node: ts.Node): void => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      if (HEX_COLOR_RE.test(node.text)) {
        const allowedIdx = remainingBaseline.indexOf(node.text);
        if (allowedIdx !== -1) {
          remainingBaseline.splice(allowedIdx, 1);
        } else {
          violations.push(`${relPath}:${lineOf(sf, node)}: ${node.text}`);
        }
      }
    }
    ts.forEachChild(node, visit);
  };

  visit(sf);
  return violations;
}

function findRawFetchViolations(relPath: string, content: string): string[] {
  const sf = parseSource(relPath, content);
  const violations: string[] = [];

  const visit = (node: ts.Node): void => {
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === 'fetch'
    ) {
      violations.push(`${relPath}:${lineOf(sf, node)}`);
    }
    ts.forEachChild(node, visit);
  };

  visit(sf);
  return violations;
}

function findTemplateCardDurationViolations(relPath: string, content: string): string[] {
  const sf = parseSource(relPath, content);
  const violations: string[] = [];

  let hasFormatTemplateDurationSecCall = false;
  let hasTemplateMetaRowRef = false;
  let hasTemplateDurationRef = false;
  let templateDurationHasTabularNums = false;

  const isStylePropRef = (node: ts.Node, propName: string): boolean =>
    ts.isPropertyAccessExpression(node) &&
    ts.isIdentifier(node.expression) &&
    node.expression.text === 'styles' &&
    node.name.text === propName;

  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      if (node.expression.text === 'formatTemplateDurationSec') {
        hasFormatTemplateDurationSecCall = true;
      } else if (
        node.expression.text === 'formatPickerDuration' &&
        node.arguments[0] &&
        ts.isPropertyAccessExpression(node.arguments[0]) &&
        node.arguments[0].name.text === 'duration'
      ) {
        violations.push(`${relPath}:${lineOf(sf, node)}: formatPickerDuration(*.duration)`);
      }
    }

    if (isStylePropRef(node, 'templateMetaRow')) {
      hasTemplateMetaRowRef = true;
    }
    if (isStylePropRef(node, 'templateDuration')) {
      hasTemplateDurationRef = true;
    }

    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      ts.isIdentifier(node.expression.expression) &&
      node.expression.expression.text === 'StyleSheet' &&
      node.expression.name.text === 'create' &&
      node.arguments[0] &&
      ts.isObjectLiteralExpression(node.arguments[0])
    ) {
      for (const prop of node.arguments[0].properties) {
        if (
          ts.isPropertyAssignment(prop) &&
          (ts.isIdentifier(prop.name) || ts.isStringLiteral(prop.name)) &&
          prop.name.text === 'templateDuration' &&
          ts.isObjectLiteralExpression(prop.initializer)
        ) {
          if (prop.initializer.getText(sf).includes('tabular-nums')) {
            templateDurationHasTabularNums = true;
          }
        }
      }
    }

    ts.forEachChild(node, visit);
  };

  visit(sf);

  if (!hasFormatTemplateDurationSecCall) {
    violations.push(`${relPath}: missing formatTemplateDurationSec() call`);
  }
  if (!hasTemplateMetaRowRef) {
    violations.push(`${relPath}: missing styles.templateMetaRow`);
  }
  if (!hasTemplateDurationRef) {
    violations.push(`${relPath}: missing styles.templateDuration`);
  }
  if (!templateDurationHasTabularNums) {
    violations.push(`${relPath}: templateDuration missing tabular-nums`);
  }

  return violations;
}

const BRIGHT_COLOR_TOKENS = new Set(['textPrimary', 'surfaceInk', 'surfaceInkHover']);
const THUMB_STYLE_NAME_RE = /Thumb|PickCard|MediaBox/;
const SLIDER_THUMB_NAME_RE = /(?:scrubber|slider)Thumb/i;

function isBrightColorsToken(node: ts.Node): string | null {
  if (
    ts.isPropertyAccessExpression(node) &&
    ts.isIdentifier(node.expression) &&
    node.expression.text === 'COLORS' &&
    BRIGHT_COLOR_TOKENS.has(node.name.text)
  ) {
    return `COLORS.${node.name.text}`;
  }
  return null;
}

function findBrightStudioBackdropViolations(relPath: string, content: string): string[] {
  if (!content.includes('AmbientMediaImage') || !content.includes('studioBackgroundColor')) {
    return [];
  }
  const sf = parseSource(relPath, content);
  const violations: string[] = [];

  const checkExpr = (expr: ts.Node, attrNode: ts.Node): void => {
    const token = isBrightColorsToken(expr);
    if (token) {
      violations.push(`${relPath}:${lineOf(sf, attrNode)}: studioBackgroundColor=${token}`);
      return;
    }
    ts.forEachChild(expr, (child) => checkExpr(child, attrNode));
  };

  const visit = (node: ts.Node): void => {
    if (
      (ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) &&
      ts.isIdentifier(node.tagName) &&
      node.tagName.text === 'AmbientMediaImage'
    ) {
      const studioAttr = node.attributes.properties.find(
        (p): p is ts.JsxAttribute =>
          ts.isJsxAttribute(p) &&
          ts.isIdentifier(p.name) &&
          p.name.text === 'studioBackgroundColor',
      );
      if (studioAttr?.initializer) {
        checkExpr(studioAttr.initializer, studioAttr);
      }
    }
    ts.forEachChild(node, visit);
  };

  visit(sf);
  return violations;
}

function findBrightThumbnailBgViolations(relPath: string, content: string): string[] {
  if (!content.includes('StyleSheet')) return [];
  const sf = parseSource(relPath, content);
  const violations: string[] = [];

  const visit = (node: ts.Node): void => {
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      ts.isIdentifier(node.expression.expression) &&
      node.expression.expression.text === 'StyleSheet' &&
      node.expression.name.text === 'create' &&
      node.arguments[0] &&
      ts.isObjectLiteralExpression(node.arguments[0])
    ) {
      for (const prop of node.arguments[0].properties) {
        if (
          ts.isPropertyAssignment(prop) &&
          (ts.isIdentifier(prop.name) || ts.isStringLiteral(prop.name)) &&
          THUMB_STYLE_NAME_RE.test(prop.name.text) &&
          !SLIDER_THUMB_NAME_RE.test(prop.name.text) &&
          ts.isObjectLiteralExpression(prop.initializer)
        ) {
          for (const sp of prop.initializer.properties) {
            if (
              ts.isPropertyAssignment(sp) &&
              ts.isIdentifier(sp.name) &&
              sp.name.text === 'backgroundColor'
            ) {
              const token = isBrightColorsToken(sp.initializer);
              if (token) {
                violations.push(
                  `${relPath}:${lineOf(sf, sp)}: ${prop.name.text}.backgroundColor=${token}`,
                );
              }
            }
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  };

  visit(sf);
  return violations;
}

const BILLING_PRICE_FORMATTER_NAMES = new Set([
  'resolveProductPrimaryDisplayPrice',
  'resolveProductRegularDisplayPrice',
  'resolveProductIntroDisplayPrice',
  'resolveProductPrimaryButtonLabel',
  'formatPlanCardFooterLabel',
  'formatBillingRenewalDisclosure',
]);

function findUnguardedBillingPriceViolations(relPath: string, content: string): string[] {
  const sf = parseSource(relPath, content);
  const formatterCallLines: number[] = [];
  let hasConsistentResolver = false;
  let hasUnpricedGuard = false;

  const visit = (node: ts.Node): void => {
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
      if (BILLING_PRICE_FORMATTER_NAMES.has(node.expression.text)) {
        formatterCallLines.push(lineOf(sf, node));
      } else if (node.expression.text === 'resolveConsistentStorePrices') {
        hasConsistentResolver = true;
      }
    } else if (ts.isIdentifier(node) && node.text === 'unpricedProductSkus') {
      hasUnpricedGuard = true;
    }
    ts.forEachChild(node, visit);
  };

  visit(sf);
  if (formatterCallLines.length === 0) return [];
  const violations: string[] = [];
  if (!hasConsistentResolver) {
    violations.push(
      `${relPath}:${formatterCallLines[0]}: calls billing price formatter without resolveConsistentStorePrices()`,
    );
  }
  if (!hasUnpricedGuard) {
    violations.push(
      `${relPath}:${formatterCallLines[0]}: calls billing price formatter without gating on unpricedProductSkus`,
    );
  }
  return violations;
}

const EMPTY_CATCH_BANNED_FILES = new Set([
  'src/stores/auth-store.ts',
  'modules/starmiro-storekit/index.ts',
  'src/components/identity/StylingWorkbench.tsx',
  'src/components/identity/styling/StylingWorkbenchHelpers.tsx',
]);

const SILENT_RETURN_CATCH_BANNED_FILES = new Set([
  'src/stores/auth-store.ts',
  'src/components/identity/StylingWorkbench.tsx',
  'src/components/identity/styling/StylingWorkbenchHelpers.tsx',
]);

const CRITICAL_GATEWAY_METHODS = new Set([
  'fetchBillingMe',
  'fetchBillingCatalog',
  'verifyAppleTransaction',
  'restoreApplePurchases',
  'createMultiView',
  'checkFilesStatus',
]);

function isSilentRejectHandler(node: ts.Expression): boolean {
  if (!ts.isArrowFunction(node) && !ts.isFunctionExpression(node)) return false;
  const body = node.body;
  if (ts.isBlock(body)) {
    if (body.statements.length === 0) return true;
    if (body.statements.length === 1 && ts.isReturnStatement(body.statements[0])) {
      const expr = body.statements[0].expression;
      if (!expr) return true;
      const txt = expr.getText().trim();
      return txt === 'undefined' || txt === 'null';
    }
    return false;
  }
  const txt = body.getText().trim();
  return txt === 'undefined' || txt === 'null';
}

function getCriticalCallLabel(expr: ts.Expression): string | null {
  let target: ts.Expression = expr;
  while (
    ts.isCallExpression(target) &&
    ts.isPropertyAccessExpression(target.expression) &&
    target.expression.name.text === 'then'
  ) {
    target = target.expression.expression;
  }
  if (!ts.isCallExpression(target) || !ts.isPropertyAccessExpression(target.expression)) {
    return null;
  }
  const recv = target.expression.expression;
  const method = target.expression.name.text;
  if (!ts.isIdentifier(recv)) return null;
  if (recv.text === 'StarmiroStoreKit') return `StarmiroStoreKit.${method}`;
  if (recv.text === 'gatewayApi' && CRITICAL_GATEWAY_METHODS.has(method)) {
    return `gatewayApi.${method}`;
  }
  return null;
}

function isSilentReturnCatchBlock(block: ts.Block): boolean {
  if (block.statements.length !== 1) return false;
  const stmt = block.statements[0];
  if (!ts.isReturnStatement(stmt)) return false;
  if (!stmt.expression) return true;
  const txt = stmt.expression.getText().trim();
  return txt === 'null' || txt === 'undefined';
}

function findSilentCriticalCatchViolations(relPath: string, content: string): string[] {
  const sf = parseSource(relPath, content);
  const violations: string[] = [];
  const checkEmptyCatch = EMPTY_CATCH_BANNED_FILES.has(relPath);
  const checkSilentReturnCatch = SILENT_RETURN_CATCH_BANNED_FILES.has(relPath);

  const visit = (node: ts.Node): void => {
    if (ts.isCatchClause(node)) {
      if (checkEmptyCatch && node.block.statements.length === 0) {
        violations.push(`${relPath}:${lineOf(sf, node)}: empty catch block in critical module`);
      } else if (checkSilentReturnCatch && isSilentReturnCatchBlock(node.block)) {
        violations.push(`${relPath}:${lineOf(sf, node)}: silent return catch block in critical module`);
      }
    }
    if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
      const prop = node.expression.name.text;
      if (prop === 'catch' && node.arguments[0] && isSilentRejectHandler(node.arguments[0])) {
        const label = getCriticalCallLabel(node.expression.expression);
        if (label) {
          violations.push(`${relPath}:${lineOf(sf, node)}: silent .catch() on ${label}`);
        }
      } else if (prop === 'then' && node.arguments[1] && isSilentRejectHandler(node.arguments[1])) {
        const label = getCriticalCallLabel(node.expression.expression);
        if (label) {
          violations.push(`${relPath}:${lineOf(sf, node)}: silent .then() reject handler on ${label}`);
        }
      }
    }
    ts.forEachChild(node, visit);
  };

  visit(sf);
  return violations;
}

/**
 * Generalized cross-file design-system and architectural invariant gate.
 * Keep per-component UI assertions out of here; add only repo-wide invariants
 * that catch recurring regressions across all screens, components, services, and domain files.
 */
describe('repo-wide design-system & boundary invariants', () => {
  it('blocks user-facing middle dots and decorative stars across all non-test app and src files', async () => {
    const files = [
      ...scanRepoFiles('app/**/*.ts*'),
      ...scanRepoFiles('src/**/*.ts*'),
    ].filter((relPath) => !relPath.includes('__tests__/'));

    const violations: string[] = [];
    for (const relPath of files) {
      violations.push(...findMiddleDotOrStarViolations(relPath, await readRepoText(relPath)));
    }

    expect(violations).toEqual([]);
  });

  it('forbids native Alert.alert dialogs across app screens and UI components', async () => {
    const files = [
      ...scanRepoFiles('app/**/*.tsx'),
      ...scanRepoFiles('src/components/**/*.tsx'),
    ];
    const violations: string[] = [];

    for (const relPath of files) {
      violations.push(...findAlertAlertViolations(relPath, await readRepoText(relPath)));
    }

    expect(violations).toEqual([]);
  });

  it('keeps adjustable tracks using touch-local coordinates as the touch target', async () => {
    const files = [...scanRepoFiles('app/**/*.tsx'), ...scanRepoFiles('src/components/**/*.tsx')];
    const violations: string[] = [];
    for (const file of files) {
      const source = await readRepoText(file);
      if (!source.includes('nativeEvent.locationX')) continue;
      const sf = parseSource(file, source);
      const visit = (node: ts.Node): void => {
        if (ts.isJsxElement(node)) {
          const attrs = node.openingElement.attributes.getText(sf);
          if (attrs.includes('accessibilityRole="adjustable"') && attrs.includes('nativeEvent.locationX')) {
            for (const child of node.children) {
              const tag = ts.isJsxElement(child) ? child.openingElement : child;
              if (!ts.isJsxOpeningElement(tag) && !ts.isJsxSelfClosingElement(tag)) continue;
              if (!tag.attributes.getText(sf).includes('pointerEvents="none"')) {
                violations.push(`${file}:${lineOf(sf, tag)}: keep decoration out of track hit testing`);
              }
            }
          }
        }
        ts.forEachChild(node, visit);
      };
      visit(sf);
    }
    expect(violations).toEqual([]);
  });

  it('enforces fontSize >= 16 on every <TextInput> style binding to prevent iOS Safari auto-zoom', async () => {
    const files = [
      ...scanRepoFiles('app/**/*.tsx'),
      ...scanRepoFiles('src/components/**/*.tsx'),
    ];

    const textInputFiles: string[] = [];
    const violations: string[] = [];

    for (const relPath of files) {
      const content = await readRepoText(relPath);
      if (/<TextInput\b/.test(content)) {
        textInputFiles.push(relPath);
      }
      violations.push(...findTextInputFontSizeViolations(relPath, content));
    }

    expect(textInputFiles.length).toBeGreaterThan(0);
    expect(violations).toEqual([]);
  });

  it('requires allowLiquidGlass={false} on every <GlassSurface> inside animated-opacity or fade <Modal> ancestors', async () => {
    const files = [
      ...scanRepoFiles('app/**/*.tsx'),
      ...scanRepoFiles('src/components/**/*.tsx'),
    ];
    const violations: string[] = [];

    for (const relPath of files) {
      violations.push(...findAnimatedGlassViolations(relPath, await readRepoText(relPath)));
    }

    expect(violations).toEqual([]);
  });

  it('prevents new hardcoded #hex literals outside tokens.ts and app/+html.tsx', async () => {
    const files = [
      ...scanRepoFiles('app/**/*.tsx'),
      ...scanRepoFiles('src/components/**/*.tsx'),
    ];
    // Strict single-occurrence baseline pin pending migration to COLORS.backdropFullWeb.
    const BASELINE_HEX_BY_FILE = new Map<string, readonly string[]>([
      ['app/_layout.tsx', ['#050507']],
    ]);
    const violations: string[] = [];

    for (const relPath of files) {
      if (relPath === 'app/+html.tsx') continue;
      violations.push(
        ...findHexColorViolations(
          relPath,
          await readRepoText(relPath),
          BASELINE_HEX_BY_FILE.get(relPath) ?? [],
        ),
      );
    }

    expect(violations).toEqual([]);
  });

  it('requires every user-data storage module under src/services/storage/ to enforce account/identity scoping', async () => {
    const storageFiles = scanRepoFiles('src/services/storage/*.ts');
    const DEVICE_LOCAL_ALLOWLIST = new Set([
      'src/services/storage/app-update-storage.ts',
      'src/services/storage/atomic-json-file.ts',
      'src/services/storage/local-file-exists.ts',
      'src/services/storage/locale-storage.ts',
      'src/services/storage/theme-storage.ts',
    ]);
    const violations: string[] = [];

    for (const relPath of storageFiles) {
      if (DEVICE_LOCAL_ALLOWLIST.has(relPath)) continue;
      const content = await readRepoText(relPath);
      const usesScopeContract =
        content.includes("from '@/domain/influencer/identity-scope'") &&
        (content.includes('IdentityStorageScope') || content.includes('AccountStorageScope'));
      if (!usesScopeContract) {
        violations.push(relPath);
      }
    }

    expect(storageFiles.length).toBeGreaterThan(0);
    expect(violations).toEqual([]);
  });

  it('routes all native storage writes through atomic-json-file instead of raw overwrite+write', async () => {
    const storageFiles = scanRepoFiles('src/services/storage/*.ts');
    const violations: string[] = [];
    for (const relPath of storageFiles) {
      if (relPath === 'src/services/storage/atomic-json-file.ts') continue;
      const content = await readRepoText(relPath);
      if (
        content.includes('create({ intermediates: true, overwrite: true })') &&
        content.includes('.write(')
      ) {
        violations.push(relPath);
      }
    }
    expect(violations).toEqual([]);
  });

  it('keeps EXPO_PUBLIC_* reads inside src/config/ and raw fetch() solely inside network-resilience.ts', async () => {
    const files = [
      ...scanRepoFiles('app/**/*.ts*'),
      ...scanRepoFiles('src/**/*.ts*'),
    ].filter((relPath) => !relPath.includes('__tests__/'));

    const APPROVED_FETCH_MODULES = new Set(['src/domain/influencer/network-resilience.ts']);

    const envViolations: string[] = [];
    const fetchViolations: string[] = [];

    for (const relPath of files) {
      const content = await readRepoText(relPath);
      if (/\bEXPO_PUBLIC_[A-Z0-9_]+\b/.test(content) && !relPath.startsWith('src/config/')) {
        envViolations.push(relPath);
      }
      if (!APPROVED_FETCH_MODULES.has(relPath)) {
        fetchViolations.push(...findRawFetchViolations(relPath, content));
      }
    }

    expect(envViolations).toEqual([]);
    expect(fetchViolations).toEqual([]);
  });

  it('requires every template card grid to format durations with formatTemplateDurationSec and tabular-nums', async () => {
    const files = [
      ...scanRepoFiles('app/**/*.tsx'),
      ...scanRepoFiles('src/components/**/*.tsx'),
    ];
    const templateGridFiles: string[] = [];
    const violations: string[] = [];

    for (const relPath of files) {
      const content = await readRepoText(relPath);
      if (content.includes('chunkTemplateRows') && content.includes('styles.templateCard')) {
        templateGridFiles.push(relPath);
        violations.push(...findTemplateCardDurationViolations(relPath, content));
      }
    }

    expect(templateGridFiles.length).toBeGreaterThanOrEqual(4);
    expect(violations).toEqual([]);
  });

  it('forbids bright ink/white backdrops on AmbientMediaImage and thumbnail containers', async () => {
    const jsxFiles = [
      ...scanRepoFiles('app/**/*.tsx'),
      ...scanRepoFiles('src/components/**/*.ts'),
      ...scanRepoFiles('src/components/**/*.tsx'),
    ];
    const violations: string[] = [];

    for (const relPath of jsxFiles) {
      const content = await readRepoText(relPath);
      if (relPath.endsWith('.tsx')) {
        violations.push(...findBrightStudioBackdropViolations(relPath, content));
      }
      violations.push(...findBrightThumbnailBgViolations(relPath, content));
    }

    expect(jsxFiles.length).toBeGreaterThan(0);
    expect(violations).toEqual([]);
  });

  it('requires every UI file calling StoreKit/catalog price formatters to resolve consistent storefront currency and gate unpriced SKUs', async () => {
    const files = [
      ...scanRepoFiles('app/**/*.{ts,tsx}'),
      ...scanRepoFiles('src/components/**/*.{ts,tsx}'),
    ].sort();
    const billingFiles: string[] = [];
    const violations: string[] = [];

    for (const relPath of files) {
      const content = await readRepoText(relPath);
      const hasFormatter = Array.from(BILLING_PRICE_FORMATTER_NAMES).some((name) =>
        content.includes(name),
      );
      if (!hasFormatter) continue;
      billingFiles.push(relPath);
      violations.push(...findUnguardedBillingPriceViolations(relPath, content));
    }

    expect(billingFiles.length).toBeGreaterThanOrEqual(3);
    expect(violations).toEqual([]);
  });

  it('forbids empty catch blocks in auth/StoreKit modules and silent catches on critical billing or generation API calls', async () => {
    const files = [
      ...scanRepoFiles('src/stores/**/*.ts'),
      ...scanRepoFiles('modules/starmiro-storekit/**/*.ts'),
      ...scanRepoFiles('src/components/identity/**/*.{ts,tsx}'),
    ]
      .filter((relPath) => !relPath.includes('__tests__/'))
      .sort();
    expect(files.length).toBeGreaterThan(0);

    const violations: string[] = [];
    for (const relPath of files) {
      const content = await readRepoText(relPath);
      violations.push(...findSilentCriticalCatchViolations(relPath, content));
    }
    expect(violations).toEqual([]);
  });

  it('enforces exact key parity, matching placeholders, non-empty strings, and zero middle dots or stars across i18n catalogs', () => {
    const zhKeys = Object.keys(ZH_CN_MESSAGES).sort();
    const enKeys = Object.keys(EN_MESSAGES).sort();
    expect(enKeys).toEqual(zhKeys);

    for (const key of zhKeys as (keyof typeof ZH_CN_MESSAGES)[]) {
      const zhVal = ZH_CN_MESSAGES[key];
      const enVal = EN_MESSAGES[key];
      expect(zhVal.trim().length).toBeGreaterThan(0);
      expect(enVal.trim().length).toBeGreaterThan(0);
      expect(zhVal).not.toContain('·');
      expect(zhVal).not.toContain('✦');
      expect(enVal).not.toContain('·');
      expect(enVal).not.toContain('✦');
      expect(extractTemplatePlaceholders(enVal)).toEqual(extractTemplatePlaceholders(zhVal));
    }
  });

  it('blocks unallowlisted CJK literals across app/ and src/components/ and keeps EN catalogs CJK-free', async () => {
    const uiFiles = [
      ...scanRepoFiles('app/**/*.ts'),
      ...scanRepoFiles('app/**/*.tsx'),
      ...scanRepoFiles('src/components/**/*.ts'),
      ...scanRepoFiles('src/components/**/*.tsx'),
    ].sort();
    expect(uiFiles.length).toBeGreaterThan(0);

    // Minimal allowlist for CN-only literals unreachable in `global`:
    // - app/+html.tsx: static web fallback <title>
    // - src/components/ui/AuthLoginSheet.tsx: CN-only +86 SMS / WeChat branch
    const CJK_ALLOWLIST = new Set([
      'app/+html.tsx',
      'src/components/ui/AuthLoginSheet.tsx',
    ]);

    const uiViolations: string[] = [];
    for (const relPath of uiFiles) {
      if (CJK_ALLOWLIST.has(relPath)) continue;
      const content = await readRepoText(relPath);
      uiViolations.push(...findCjkViolations(relPath, content));
    }
    expect(uiViolations).toEqual([]);

    const enViolations: string[] = [];
    // `me.languageZhCn` intentionally renders the Chinese autonym in the Language switcher.
    for (const [key, val] of Object.entries(EN_MESSAGES)) {
      if (key === 'me.languageZhCn') continue;
      if (CJK_RE.test(val)) {
        enViolations.push(`src/i18n/en.ts:${key}: ${val.slice(0, 40)}`);
      }
      if (val.includes('·') || val.includes('✦')) {
        enViolations.push(`src/i18n/en.ts:${key}: forbidden dot/star`);
      }
    }

    const stylingEnSrc = await readRepoText('src/domain/influencer/styling-labels-en.ts');
    enViolations.push(...findCjkViolations('src/domain/influencer/styling-labels-en.ts', stylingEnSrc));
    enViolations.push(
      ...findMiddleDotOrStarViolations('src/domain/influencer/styling-labels-en.ts', stylingEnSrc),
    );

    // Check English output values in mock-catalog-en.ts (source lookup keys may be Chinese).
    const mockEnPath = 'src/domain/influencer/mock-catalog-en.ts';
    const mockEnSrc = await readRepoText(mockEnPath);
    const mockSf = parseSource(mockEnPath, mockEnSrc);
    const visitMockEn = (node: ts.Node): void => {
      if (
        ts.isVariableDeclaration(node) &&
        ts.isIdentifier(node.name) &&
        node.name.text.endsWith('_EN') &&
        node.initializer &&
        ts.isObjectLiteralExpression(node.initializer)
      ) {
        for (const prop of node.initializer.properties) {
          if (ts.isPropertyAssignment(prop) && ts.isStringLiteral(prop.initializer)) {
            if (CJK_RE.test(prop.initializer.text)) {
              enViolations.push(
                `${mockEnPath}:${lineOf(mockSf, prop.initializer)}: ${prop.initializer.text.slice(0, 40)}`,
              );
            }
            if (prop.initializer.text.includes('·') || prop.initializer.text.includes('✦')) {
              enViolations.push(`${mockEnPath}:${lineOf(mockSf, prop.initializer)}: forbidden dot/star`);
            }
          }
        }
      }
      ts.forEachChild(node, visitMockEn);
    };
    visitMockEn(mockSf);
    expect(enViolations).toEqual([]);

    const cnBrandLeaks: string[] = [];
    for (const [key, val] of Object.entries(ZH_CN_MESSAGES)) {
      if (key === 'brand.name.cn') continue;
      if (val.includes('星镜拍')) {
        cnBrandLeaks.push(`src/i18n/zh-CN.ts:${key}: ${val.slice(0, 40)}`);
      }
    }
    expect(cnBrandLeaks).toEqual([]);
  });
});

describe('design-system invariant helper self-tests', () => {
  it('catches middle dots inside strings with slashes while ignoring regex sanitizers and comments', () => {
    const sample = `
      // no · allowed in comments
      const cleaned = raw.replace(/·/g, ' ');
      const bad = 'https://example.com · foo/bar';
    `;
    expect(findMiddleDotOrStarViolations('src/sample.ts', sample)).toEqual(['src/sample.ts:4']);
  });

  it('catches undersized TextInput style bindings without false-positiving on unrelated labels', () => {
    const badNamed = `
      export function Demo() {
        return <TextInput style={styles.codeBox} />;
      }
      const styles = StyleSheet.create({ codeBox: { fontSize: 14 } });
    `;
    expect(findTextInputFontSizeViolations('src/badNamed.tsx', badNamed)).toEqual([
      'src/badNamed.tsx:3 sizes=[14]',
    ]);

    const badInline = `
      export function Demo() {
        return <TextInput style={{ fontSize: 13 }} />;
      }
    `;
    expect(findTextInputFontSizeViolations('src/badInline.tsx', badInline)).toEqual([
      'src/badInline.tsx:3 sizes=[13]',
    ]);

    const goodWithSmallLabel = `
      export function Demo() {
        return (
          <View>
            <Text style={styles.searchEmptyTitle}>无结果</Text>
            <TextInput style={[styles.input, hasErr && styles.inputErr]} />
          </View>
        );
      }
      const styles = StyleSheet.create({
        input: { fontSize: 16 },
        inputErr: { borderWidth: 1 },
        searchEmptyTitle: { fontSize: 13 },
      });
    `;
    expect(findTextInputFontSizeViolations('src/good.tsx', goodWithSmallLabel)).toEqual([]);
  });

  it('catches unguarded GlassSurface inside animated opacity or fade Modal even when a sibling sets allowLiquidGlass={false}', () => {
    const animatedSample = `
      export function Demo() {
        return (
          <View>
            <Animated.View style={{ opacity: fade }}>
              <GlassSurface variant="floating" />
            </Animated.View>
            <GlassSurface variant="clear" allowLiquidGlass={false} />
          </View>
        );
      }
    `;
    expect(findAnimatedGlassViolations('src/anim.tsx', animatedSample)).toEqual(['src/anim.tsx:6']);

    const fadeModalSample = `
      export function Demo() {
        return (
          <Modal animationType="fade">
            <GlassSurface variant="clear" />
            <GlassSurface variant="clear" allowLiquidGlass={false} />
          </Modal>
        );
      }
    `;
    expect(findAnimatedGlassViolations('src/modal.tsx', fadeModalSample)).toEqual([
      'src/modal.tsx:5',
    ]);
  });

  it('enforces single-occurrence hex baseline pin while ignoring non-hex fragments', () => {
    const layoutSample = `
      const anchor = '#section';
      const first = '#050507';
      const second = '#050507';
      const other = '#121212';
    `;
    expect(findHexColorViolations('app/_layout.tsx', layoutSample, ['#050507'])).toEqual([
      'app/_layout.tsx:4: #050507',
      'app/_layout.tsx:5: #121212',
    ]);
  });

  it('catches bare fetch() calls while ignoring object method calls like client.fetch()', () => {
    const sample = `
      client.fetch('x');
      fetch('https://example.com');
    `;
    expect(findRawFetchViolations('src/services/api/gateway-client.ts', sample)).toEqual([
      'src/services/api/gateway-client.ts:3',
    ]);
  });

  it('catches missing or mm:ss template card durations while allowing album formatPickerDuration(item.durationSec)', () => {
    const badSample = `
      export function BadGrid() {
        const d = formatPickerDuration(item.duration);
        const album = formatPickerDuration(entry.durationSec);
        return <View style={styles.templateCard}><Text>{d}{album}</Text></View>;
      }
      const styles = StyleSheet.create({
        templateCard: {},
        templateDuration: { fontSize: 12 },
      });
    `;
    expect(findTemplateCardDurationViolations('src/badGrid.tsx', badSample)).toEqual([
      'src/badGrid.tsx:3: formatPickerDuration(*.duration)',
      'src/badGrid.tsx: missing formatTemplateDurationSec() call',
      'src/badGrid.tsx: missing styles.templateMetaRow',
      'src/badGrid.tsx: missing styles.templateDuration',
      'src/badGrid.tsx: templateDuration missing tabular-nums',
    ]);

    const goodSample = `
      export function GoodGrid() {
        const d = formatTemplateDurationSec(item.duration);
        const album = formatPickerDuration(entry.durationSec);
        return (
          <View style={styles.templateCard}>
            <View style={styles.templateMetaRow}>
              <Text style={styles.templateDuration}>{d}{album}</Text>
            </View>
          </View>
        );
      }
      const styles = StyleSheet.create({
        templateCard: {},
        templateMetaRow: {},
        templateDuration: { fontSize: 12, fontVariant: ['tabular-nums'] },
      });
    `;
    expect(findTemplateCardDurationViolations('src/goodGrid.tsx', goodSample)).toEqual([]);
  });

  it('catches bright ink/white studioBackgroundColor and thumbnail container backgroundColor tokens', () => {
    const badJsx = `
      export function Demo() {
        return <AmbientMediaImage source={src} fit="ambient-contain" studioBackgroundColor={COLORS.surfaceInkHover} />;
      }
      const styles = StyleSheet.create({
        optThumb: { backgroundColor: COLORS.textPrimary },
        miniPickCard: { backgroundColor: COLORS.surfaceInk },
        previewMediaBox: { backgroundColor: COLORS.surfaceInkHover },
        scrubberThumb: { backgroundColor: COLORS.surfaceInk },
        plainCard: { backgroundColor: COLORS.textPrimary },
      });
    `;
    expect(findBrightStudioBackdropViolations('src/badThumb.tsx', badJsx)).toEqual([
      'src/badThumb.tsx:3: studioBackgroundColor=COLORS.surfaceInkHover',
    ]);
    expect(findBrightThumbnailBgViolations('src/badThumb.tsx', badJsx)).toEqual([
      'src/badThumb.tsx:6: optThumb.backgroundColor=COLORS.textPrimary',
      'src/badThumb.tsx:7: miniPickCard.backgroundColor=COLORS.surfaceInk',
      'src/badThumb.tsx:8: previewMediaBox.backgroundColor=COLORS.surfaceInkHover',
    ]);
  });

  it('catches billing UI files calling price formatters without resolveConsistentStorePrices and unpricedProductSkus', () => {
    const unguarded = `
      export function BadPaywall({ plan, storePrices }: any) {
        return <Text>{resolveProductPrimaryDisplayPrice(plan, storePrices, 'USD').displayPrice}</Text>;
      }
    `;
    expect(findUnguardedBillingPriceViolations('src/badPaywall.tsx', unguarded)).toEqual([
      'src/badPaywall.tsx:3: calls billing price formatter without resolveConsistentStorePrices()',
      'src/badPaywall.tsx:3: calls billing price formatter without gating on unpricedProductSkus',
    ]);

    const guarded = `
      export function GoodPaywall({ plans, storePrices }: any) {
        const res = resolveConsistentStorePrices(plans, storePrices, 'USD');
        return plans.map((plan: any) =>
          res.unpricedProductSkus.has(plan.sku_code)
            ? '--'
            : resolveProductPrimaryDisplayPrice(plan, storePrices, 'USD').displayPrice,
        );
      }
    `;
    expect(findUnguardedBillingPriceViolations('src/goodPaywall.tsx', guarded)).toEqual([]);
  });

  it('catches empty catches in auth/StoreKit modules and silent rejection handlers on critical billing or generation calls', () => {
    const badAuth = `
      async function run(token: string, txId: string) {
        try {
          await gatewayApi.fetchBillingMe(token).catch(() => null);
          await StarmiroStoreKit.finishTransaction(txId).catch(() => undefined);
          await gatewayApi.createMultiView(token, 'id', 'req').then(() => 1).catch(() => undefined);
        } catch {}
      }
    `;
    expect(findSilentCriticalCatchViolations('src/stores/auth-store.ts', badAuth)).toEqual([
      'src/stores/auth-store.ts:4: silent .catch() on gatewayApi.fetchBillingMe',
      'src/stores/auth-store.ts:5: silent .catch() on StarmiroStoreKit.finishTransaction',
      'src/stores/auth-store.ts:6: silent .catch() on gatewayApi.createMultiView',
      'src/stores/auth-store.ts:7: empty catch block in critical module',
    ]);

    const goodAuth = `
      async function run(token: string, txId: string) {
        try {
          await StarmiroStoreKit.finishTransaction(txId);
        } catch (err) {
          console.warn('failed', err);
        }
      }
    `;
    expect(findSilentCriticalCatchViolations('src/stores/auth-store.ts', goodAuth)).toEqual([]);

    const badStyling = `
      function pick() {
        try {
          return 1;
        } catch {}
      }
    `;
    expect(findSilentCriticalCatchViolations('src/components/identity/StylingWorkbench.tsx', badStyling)).toEqual([
      'src/components/identity/StylingWorkbench.tsx:5: empty catch block in critical module',
    ]);

    const badHelper = `
      function buildTarget() {
        try {
          return {};
        } catch {
          return null;
        }
      }
    `;
    expect(
      findSilentCriticalCatchViolations(
        'src/components/identity/styling/StylingWorkbenchHelpers.tsx',
        badHelper,
      ),
    ).toEqual([
      'src/components/identity/styling/StylingWorkbenchHelpers.tsx:5: silent return catch block in critical module',
    ]);

    const goodStyling = `
      function pick() {
        try {
          return 1;
        } catch (err) {
          console.warn('failed', err);
          return null;
        }
      }
    `;
    expect(findSilentCriticalCatchViolations('src/components/identity/StylingWorkbench.tsx', goodStyling)).toEqual([]);
  });

  it('keeps every creation bottomDock rounded with 28pt continuous squircle top corners', async () => {
    const inspectBottomDocks = (
      relPath: string,
      content: string,
    ): { count: number; violations: string[] } => {
      const sf = parseSource(relPath, content);
      let count = 0;
      const violations: string[] = [];
      const isRadiiSheet = (expr: ts.Expression): boolean =>
        ts.isPropertyAccessExpression(expr) &&
        ts.isIdentifier(expr.expression) &&
        expr.expression.text === 'RADII' &&
        expr.name.text === 'sheet';

      const visit = (node: ts.Node): void => {
        if (
          ts.isCallExpression(node) &&
          ts.isPropertyAccessExpression(node.expression) &&
          ts.isIdentifier(node.expression.expression) &&
          node.expression.expression.text === 'StyleSheet' &&
          node.expression.name.text === 'create' &&
          node.arguments[0] &&
          ts.isObjectLiteralExpression(node.arguments[0])
        ) {
          for (const entry of node.arguments[0].properties) {
            if (
              ts.isPropertyAssignment(entry) &&
              ts.isIdentifier(entry.name) &&
              entry.name.text === 'bottomDock' &&
              ts.isObjectLiteralExpression(entry.initializer)
            ) {
              count += 1;
              let hasSquircle = false;
              let hasTopLeft = false;
              let hasTopRight = false;
              let hasOverflowHidden = false;
              for (const prop of entry.initializer.properties) {
                if (
                  ts.isSpreadAssignment(prop) &&
                  ts.isIdentifier(prop.expression) &&
                  prop.expression.text === 'SQUIRCLE'
                ) {
                  hasSquircle = true;
                } else if (ts.isPropertyAssignment(prop) && ts.isIdentifier(prop.name)) {
                  if (prop.name.text === 'borderTopLeftRadius' && isRadiiSheet(prop.initializer)) {
                    hasTopLeft = true;
                  } else if (
                    prop.name.text === 'borderTopRightRadius' &&
                    isRadiiSheet(prop.initializer)
                  ) {
                    hasTopRight = true;
                  } else if (
                    prop.name.text === 'overflow' &&
                    ts.isStringLiteral(prop.initializer) &&
                    prop.initializer.text === 'hidden'
                  ) {
                    hasOverflowHidden = true;
                  }
                }
              }
              const missing: string[] = [];
              if (!hasSquircle) missing.push('...SQUIRCLE');
              if (!hasTopLeft) missing.push('borderTopLeftRadius: RADII.sheet');
              if (!hasTopRight) missing.push('borderTopRightRadius: RADII.sheet');
              if (!hasOverflowHidden) missing.push("overflow: 'hidden'");
              if (missing.length > 0) {
                violations.push(
                  `${relPath}:${lineOf(sf, entry)}: bottomDock missing ${missing.join(', ')}`,
                );
              }
            }
          }
        }
        ts.forEachChild(node, visit);
      };

      visit(sf);
      return { count, violations };
    };

    const badDock = inspectBottomDocks(
      'src/components/example/styles.ts',
      `const styles = StyleSheet.create({ bottomDock: { backgroundColor: COLORS.surfaceCard } });`,
    );
    expect(badDock.count).toBe(1);
    expect(badDock.violations).toHaveLength(1);

    const goodDock = inspectBottomDocks(
      'src/components/example/styles.ts',
      `const styles = StyleSheet.create({ bottomDock: { ...SQUIRCLE, backgroundColor: COLORS.surfaceCard, borderTopLeftRadius: RADII.sheet, borderTopRightRadius: RADII.sheet, overflow: 'hidden' } });`,
    );
    expect(goodDock).toEqual({ count: 1, violations: [] });

    const files = [...scanRepoFiles('app/**/*.{ts,tsx}'), ...scanRepoFiles('src/components/**/*.{ts,tsx}')]
      .filter((p) => !p.includes('__tests__') && !p.endsWith('.test.ts') && !p.endsWith('.test.tsx'));
    let totalCount = 0;
    const allViolations: string[] = [];
    for (const relPath of files) {
      const content = await readRepoText(relPath);
      if (!content.includes('bottomDock')) continue;
      const res = inspectBottomDocks(relPath, content);
      totalCount += res.count;
      allViolations.push(...res.violations);
    }

    expect(totalCount).toBeGreaterThanOrEqual(2);
    expect(allViolations).toEqual([]);
  });

  it('unifies filter chips and compact dock/drawer pills to 32pt visual height inside 44pt touch wrappers', async () => {
    const checks: { file: string; styleName: string; heightRe: RegExp }[] = [
      { file: 'app/index.tsx', styleName: 'categoryPillInner', heightRe: /height:\s*32/ },
      { file: 'src/components/remake/RemakeStyleDock.tsx', styleName: 'drawerIconPill', heightRe: /height:\s*32/ },
      { file: 'src/components/remake/RecentProjectPickerSheet.tsx', styleName: 'primaryTabPill', heightRe: /height:\s*32/ },
      { file: 'src/components/identity/RetouchComposer.tsx', styleName: 'suggestionChipPill', heightRe: /height:\s*32/ },
      { file: 'app/search.tsx', styleName: 'recentChipPill', heightRe: /height:\s*32/ },
      { file: 'app/upscale-image.tsx', styleName: 'compactChipPill', heightRe: /height:\s*32/ },
      { file: 'app/upscale-video.tsx', styleName: 'compactChipPill', heightRe: /height:\s*32/ },
      { file: 'app/remake.tsx', styleName: 'headChipPill', heightRe: /height:\s*32/ },
      { file: 'src/components/identity/styling/styles.ts', styleName: 'subChipPill', heightRe: /height:\s*32/ },
      { file: 'src/components/character-design/styles.ts', styleName: 'subcatChipPill', heightRe: /height:\s*32/ },
    ];

    for (const check of checks) {
      const src = await readRepoText(check.file);
      const blockRe = new RegExp(`${check.styleName}:\\s*\\{[^}]*\\}`);
      const match = src.match(blockRe);
      expect(match, `${check.file} missing ${check.styleName}`).not.toBeNull();
      expect(match![0], `${check.file} ${check.styleName} should use 32pt height`).toMatch(
        check.heightRe,
      );
    }
  });
});
