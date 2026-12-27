/**
 * Options for ESLint's `no-restricted-syntax`, shared by the web and mobile
 * configs: user-facing text written in a component is an error, it belongs in
 * the i18n files. Text without two letters in a row (" · ", "#") is allowed.
 */
const TEXT = '[value=/[A-Za-zÀ-ÿ]{2}/]';
const RAW_TEXT = '[value.raw=/[A-Za-zÀ-ÿ]{2}/]';

const PROPS =
  '/^(alt|aria-(label|description|placeholder|roledescription|valuetext)|accessibility(Label|Hint)|title|label|fieldLabel|placeholder|hint|text|emptyText|emptyLabel|heading|message)$/';
const OPTIONS =
  '/^(title|headerTitle|headerBackTitle|tabBarLabel|accessibilityLabel|accessibilityHint|placeholder)$/';

/** The literals an expression can evaluate to: 'x', `x ${y}`, a ? 'x' : 'y', a && 'x'. */
const literalsIn = parent => [
  `${parent} > Literal${TEXT}`,
  `${parent} > TemplateLiteral > TemplateElement${RAW_TEXT}`,
  `${parent} > ConditionalExpression > Literal.consequent${TEXT}`,
  `${parent} > ConditionalExpression > Literal.alternate${TEXT}`,
  `${parent} > LogicalExpression > Literal.right${TEXT}`,
];

const selectors = [
  `JSXText${TEXT}`,
  ...literalsIn(':matches(JSXElement, JSXFragment) > JSXExpressionContainer'),
  `JSXAttribute[name.name=${PROPS}] > Literal${TEXT}`,
  ...literalsIn(`JSXAttribute[name.name=${PROPS}] > JSXExpressionContainer`),
  ...literalsIn(`Property[key.name=${OPTIONS}]`),
  // Alert.alert('…') on mobile, window.confirm('…') on web.
  `CallExpression[callee.object.name="Alert"] > Literal${TEXT}`,
  `CallExpression[callee.property.name=/^(alert|confirm|prompt)$/] > Literal${TEXT}`,
];

module.exports = [
  'error',
  ...selectors.map(selector => ({
    selector,
    message:
      "User-facing text must come from the i18n files: use t('key') and add the key to en and es.",
  })),
];
