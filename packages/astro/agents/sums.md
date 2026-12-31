# Sums, a quiz and steps, with nothing but content

Use this when a page works something out from what a visitor sets, or shows and hides parts of itself. `interactive.md`, beside this file, lists everything that is built in, and has the rules for a widget of your own.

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

Write a widget of your own only for something these don't cover.

Tell the person first: this adds code that runs in their visitors' browsers. If they asked for the interactive thing themselves, don't stop to ask again. Build it, and say so in your summary and in the pull request's first line.
