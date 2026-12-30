# Something interactive

For a quiz, a calculator, a filter, a game, or an effect on every page. Most of these are built in, and are content like any other. A widget of your own is for the rest.

**Look here first. Carapace already does these, with nothing to write:**

- **A calculator, a quote, an order total, a unit switch or anything worked out from what the visitor sets** (a number, a slider, a tick box or a choice), and the total or the count of a list of them: `input`, `calc` and `output`, and `visible` on a `section`, a `card` or a `callout` to show it only while a formula is true. The `input` block's page has a whole example.
- **Tabs**: `tab` blocks, one after another. Sections one under the other with scripts off.
- **Steps, "show more" and a switch**: a `button` with `set` and `to` changes an `input`, and every block with `visible` follows. Such a button has no `href`. The last worked example below is a set of steps.
- **A search box over a list**: `filter="Search the services"` on a `grid`, a `stack` or a `collection`. The value is the box's label.
- **A Copy button on a code block**: every code block has one. Add a line above the code that isn't part of it, such as the file or the folder a command runs in, with a title: ` ```sh {% title="In your site's folder" %} `.
- **Come in on scroll**: `reveal` on a `section`, a `grid` or a `figure`, with how: `reveal="up"` (fade and lift, and what `reveal=true` means), `"fade"`, `"left"`, `"right"` or `"zoom"`. Speed is the theme's `--speed`, for the whole site. **Figures that count up**: `count=true` on `stat`. Both are decoration, so add them only when the person asks for motion. For a way in that is not one of the five, restyle `.reveal-wait` and `.reveal-in` in `src/styles/custom.css`.
- **A notice a visitor can close**: `close=true` on a `callout`. It stays closed for them until its words change.
- **Show and hide**: the `details` block. **A row that scrolls**: `carousel`. **Pictures that open large**: `gallery`. **Light and dark**: `"colourSwitch": true` in `content/site.json`. **A heading written out a letter at a time**: `typed=true` on `hero`, once, when the page opens. Decoration, so only when the person asks.

## Worked examples, with nothing but content

Each of these is a page's content and passes the check as written. A value's name is the page's own, so two on one page can't share one.

**A question with one right answer.** The right choice has the number 1, every wrong one 2, and the first choice, which asks, 0.

```markdoc
{% input
   name="flour"
   label="Which flour makes rye bread?"
   type="select"
   options="Choose one: 0, Wheat: 2, Rye: 1, Corn: 2" /%}

{% callout type="tip" visible="flour = 1" %}
Right. Rye it is.
{% /callout %}

{% callout visible="flour = 2" %}
Not that one. Try again.
{% /callout %}
```

**A score over several questions.** Give each question a `calc` that is 1 when it is right, name them all `right_` and something, and add them up.

```markdoc
{% input name="q_rye" label="Rye bread is made of rye" type="checkbox" /%}

{% input name="q_salt" label="Bread needs no salt" type="checkbox" /%}

{% calc name="right_rye" formula="q_rye = 1" /%}

{% calc name="right_salt" formula="q_salt = 0" /%}

{% calc name="score" formula="total(right)" /%}

You have {% output value="score" /%} of 2 right.
```

**Cards by category.** One choice, and each card shows while its own number is chosen or everything is.

```markdoc
{% input
   name="kind"
   label="Show"
   type="select"
   options="Everything: 0, Bread: 1, Cakes: 2" /%}

{% grid columns=2 %}
{% card visible="kind = 0 or kind = 1" %}
### Sourdough

Baked each morning.
{% /card %}

{% card visible="kind = 0 or kind = 2" %}
### Lemon cake

By the slice or whole.
{% /card %}
{% /grid %}
```

**Two measures of the same thing.** Write both, and show one. The words stay words, so nothing is converted wrongly.

```markdoc
{% input name="ounces" label="Show ounces" type="checkbox" /%}

{% section visible="not ounces" %}
500 g of flour and 10 g of salt.
{% /section %}

{% section visible="ounces" %}
18 oz of flour and a third of an ounce of salt.
{% /section %}
```

**An order total.** Name every line `basket_` and something, and one formula adds them however many there are.

```markdoc
{% input name="loaves" label="Loaves" value=1 min=0 /%}

{% input name="wrap" label="Gift wrap" type="checkbox" /%}

{% calc name="basket_loaves" formula="loaves * 6" /%}

{% calc name="basket_wrap" formula="wrap * 3" /%}

{% calc name="due" formula="total(basket)" /%}

That comes to {% output value="due" /%} dollars.
```

Write a widget of your own only for something these don't cover.

Tell the person first: this adds code that runs in their visitors' browsers. If they asked for the interactive thing themselves, don't stop to ask again. Build it, and say so in your summary and in the pull request's first line.

**Steps, one at a time.** A button sets the `input`, and each `section` shows for one value of it. The input's `min` and `max` hold, so Back does nothing on the first step and Next nothing on the last. With scripts off the first step shows and the buttons are off.

```markdoc
{% input name="step" label="Step" value=1 min=1 max=3 /%}

{% section visible="step = 1" %}
Pick a day.
{% /section %}

{% section visible="step = 2" %}
Pick a time.
{% /section %}

{% section visible="step = 3" %}
Tell us who is coming.
{% /section %}

{% button label="Back" set="step" to="step - 1" tone="plain" /%}

{% button label="Next" set="step" to="step + 1" /%}
```

`to="1 - on"` switches a tick box named `on`, and `to="1"` on a button named "Show more" opens a block with `visible="more = 1"`.

## The rules

1. **The page works without the script.** Build the widget's HTML in a component, `src/behaviours/<Name>.astro`, so it is on the page before any script runs. The script adds to it. A `<canvas>` is the exception, because it is blank until a script draws on it: put one sentence beside it that says what it is and that it needs a browser with scripts on, and keep its buttons `hidden` until the script runs.
2. **The script is a plain `<script>` in that component, with no attributes.** Astro bundles it, and the build writes its hash into the page's security policy, so it runs and nothing else does. Longer code goes in `.ts` files in `src/behaviours/` that the script imports. No `is:inline`, no script file in `public/`, no script in a page, ever. Each of those fails the build.
3. **Every word a visitor sees is in `content/`.** The page passes wording to the tag, or the component reads a `.json` file in `content/`. A script holds no sentences, and neither does `src/blocks.mjs`. For "1 guest, 2 guests", pass both forms from content. A canvas's label and anything a script writes on it come from the tag's attributes too.
4. **A collection** (recipes, events, products) is named in the site's settings, with one file for each entry in `content/`, and the `collection` block shows it as HTML at build. Read the `collections.md` guide. A widget that needs the entries as data gets them from the tag's attributes or a `.json` file in `content/`.
5. **No calls to other sites.** No `fetch`, no script or font from another address.
6. **Browser storage** (`localStorage`) only for the visitor's own choices, such as a score or a setting. Some browsers block it, so catch the error and carry on without it. Say so in the pull request.
7. **Styles go in `src/styles/custom.css`**, and every class starts with the widget's name (`quiz-option`, not `option`), so two widgets can't restyle each other. No `<style>` in a component and no `style=` attributes: both fail the build. A script may set a style on an element. A script that paints, as on a canvas, reads its colours from custom properties set in `custom.css`, with a light and a dark value, so it follows the visitor's mode.
8. **Keep it small.** Past 25 KB of script on one page, compressed, stop and ask.

## The files you may change for this

| File | Change |
| --- | --- |
| `src/behaviours/<Name>.astro` | New. The widget's HTML and its `<script>`. |
| `src/behaviours/*.ts` | New. Code the script imports. |
| `src/blocks.mjs` | The widget's tag, as a block of the site's own. See below, and `own-blocks.md`, beside this file. |

A page can use a tag only when Carapace knows it. Add the widget as a block, in `src/blocks.mjs`. A new site has no such file: make it, and Carapace reads it with nothing else to change.

```js
export const blocks = {
  quiz: {
    description: 'A short quiz with a score.',
    useWhen: 'A page asks the visitor a few questions.',
    attributes: {
      title: { type: 'string', description: 'The quiz’s name, shown above it.', required: true },
      questions: { type: 'string', description: 'The .json file with the questions, next to the page.', required: true },
    },
    children: 'none',
    example: '{% quiz title="Which bread are you?" questions="./quiz.json" /%}',
    // What the Markdown copy of the page says in the widget's place. It comes from the page, like every other word.
    markdown: ({ title }) => title,
    behaviour: null,
    component: './src/behaviours/Quiz.astro',
  },
};
```

`children` is `'none'` for a tag that closes itself, or `'flow'` for one that holds Markdown. An attribute's `type` is `string`, `number`, `boolean` or `url`. The `example` has to pass the check as a page of its own, so make it real. From then on `npm run check` checks the tag like any other block: a wrong attribute is an error with a fix.

An effect on every page (snow, a scroll effect) is the one case that needs `src/layouts/Site.astro`: add its component after `<slot />` and nothing else.

The security headers and the policy for scripts are written by the build. There is no file for them in the site, and nothing to change.

## Bigger than a widget

A game on one screen, drawn on a canvas or not, is a widget: build it by the rules above. A game with levels, a tool with several screens, or anything that wants sound, offline use, installing as an app or a background worker is more than a widget. Stop and tell the person what it needs before you build it.

## Try it in a browser

`npm run check` first. It opens each page that has a script in a browser, where there is one, and stops on a script that fails, a request to a site the settings don't list, something the page's own policy blocks, and a page that sends its visitor away. It presses nothing, so a pass says nothing about whether the widget works. Then `npm run build` and serve the built site with `npx wrangler dev`, which sends the headers the build wrote. Open every page that has a widget and use it, at a computer's width and a phone's, with the phone upright and on its side. Every button must be easy to tap, and the console must stay empty. If you can't open a browser, say so plainly, and say the widget is untested.

## Done when

`npm run check` passes, each widget shows its content with scripts turned off (for a canvas, the sentence beside it), you have used each widget in a browser with an empty console or said that you couldn't, `SITE.md` lists each widget with its tag and the page it is on, and the pull request says in its first line that it adds code that runs in visitors' browsers.
