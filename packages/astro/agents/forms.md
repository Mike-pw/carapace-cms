# A form

A form on this site is plain HTML that posts to a form service the owner has an account with. Carapace has no server and keeps nothing a visitor sends. Don't offer a form during the first build unless the person asked for one.

## First, ask where it should go

Ask the person which form service or CRM they use, and for the address it gives for a form. Any service that takes a plain HTML form works. Never sign up for a service for them, and never ask for a password.

**If they have none, suggest Web3Forms.** It is free to start and needs no account: the person types their email address at https://web3forms.com, and an access key arrives in their inbox. Answers to the form then go to that inbox. Ask them to paste the key to you. It isn't a secret, since every visitor's browser sees it. Then use the Web3Forms definition under "What each service needs". If they would rather use another service, use that one.

If they don't want a form service at all, don't add a form. A form that looks right and sends nothing is worse than no form. Put a phone link and an email link on the page instead, with the details they gave you, and say so:

```markdoc
{% button href="tel:+15550100" label="Call us" /%}

{% button href="mailto:hello@example.com" label="Email us" tone="plain" /%}
```

## Steps

1. **Define the form** in `carapace.settings.json`, at the site's root, beside what is there. Everything about it is here: its fields, its button, and where it goes.

   ```json
   {
     "layout": "./src/layouts/Site.astro",
     "forms": {
       "contact": {
         "endpoint": "https://forms.example.com/f/abc123",
         "fields": [
           { "name": "name", "label": "Your name", "type": "text", "required": true },
           { "name": "email", "label": "Email", "type": "email", "required": true },
           { "name": "phone", "label": "Phone", "type": "phone" },
           { "name": "topic", "label": "What is it about?", "type": "choice", "options": ["A booking", "A question"] },
           { "name": "message", "label": "Message", "type": "long-text", "required": true },
           { "name": "news", "label": "Send me the newsletter", "type": "checkbox" }
         ],
         "submit": "Send message",
         "thanks": "/thanks/"
       }
     }
   }
   ```
2. **Put it on a page** by its name. The page holds no address and no field.

   ```markdoc
   {% form name="contact" %}
   We answer within two working days.
   {% /form %}
   ```
3. **Add the thank-you page**, `content/thanks.mdoc`, saying what happens next, with `noindex: true` in its metadata: nobody should find it by search. The check fails if `thanks` names a page the site doesn't have.
4. **Check and ship** the usual way, with the settings, the page that shows the form and the thank-you page in one pull request: the page fails the check without the settings. The pull request needs the person's approval, and the check's comment tells them in plain words where the form sends what visitors type. Tell them to read that line.
5. **Tell the person to send one real message** from the preview and look for it in their form service. You can't see their inbox, so don't say the form works until they have.

## What a form takes

| Setting | What it is |
| --- | --- |
| `endpoint` | Where it posts: the address the form service gives. Needed. |
| `fields` | The fields, in order. Each has a `name`, a `label`, a `type`, and `"required": true` if it must be filled in. |
| `submit` | The words on the button. `Send` when left out. |
| `thanks` | The site's own page a visitor lands on after sending, such as `/thanks/`. |
| `thanksField` | The name of the hidden field the service reads that page's address from. Set it only when the service's docs name one. The build sends the whole address, so `content/site.json` needs `url`. |
| `trap` | The name of the trap field the service checks for spam. Set it only when the service's docs name one. The build adds a field people never see. |
| `fallback` | A second place for a message the first one refuses. Optional. See "A fallback" below. |

| Field `type` | What a visitor gets |
| --- | --- |
| `text` | One line of text |
| `email` | An email address. The browser checks it looks like one. |
| `phone` | A phone number |
| `long-text` | A box for several lines |
| `choice` | A list to pick one from. Needs `options`: `["First", "Second"]`, or `{ "label": "...", "value": "..." }` when the service wants a value of its own. |
| `checkbox` | A box to tick. Sends `yes`, or its `value`. |
| `number`, `date` | A number, a date |
| `hidden` | Nothing. It sends a fixed `value` the service asks for, such as an account key. It has no `label`. |

A field's `name` is what the service receives the answer under. When the service or a CRM gives names of its own (`EMAIL`, `00N5e00000abcde`), use them exactly. A browser offers to fill in a name, an email address and a phone number by itself. For another field it could fill in, add `"autocomplete"`, such as `"organization"` or `"postal-code"`.

## A fallback

A form service can stop taking messages: a plan runs out, a key is deleted, the service is down. The visitor then sees an error and the owner never hears of it. A `fallback` is a second place for the message: a second form service, or a second account at the same one. Offer it when the form matters to the business. Don't add one unasked.

```json
{
  "forms": {
    "contact": {
      "endpoint": "https://api.web3forms.com/submit",
      "fields": [
        { "name": "email", "label": "Email", "type": "email", "required": true },
        { "name": "message", "label": "Message", "type": "long-text", "required": true },
        { "name": "access_key", "type": "hidden", "value": "<key>" }
      ],
      "fallback": {
        "endpoint": "https://formspree.io/f/abc123",
        "fields": [{ "name": "source", "type": "hidden", "value": "fallback" }]
      }
    }
  }
}
```

- `endpoint` is the second address. `fields` holds only `hidden` fields: the fixed values the second place asks for, such as its own key. What the visitor typed is sent as it is.
- A form with a fallback is sent by a small script, the only one a form has. When the first address refuses the message or doesn't answer, the same message goes to the fallback, with one more field, `carapace_note`, that tells the owner the main form may not have taken it. When both fail, the visitor is told it wasn't sent, and what they typed stays in the form.
- With scripts off the form posts the plain way, to `endpoint` only.
- Both services must answer a form sent by a script, and both addresses are https. Their docs say so under "AJAX" or "JavaScript". Web3Forms and Formspree both do. A CRM's form address often doesn't: there the script can't read the answer, so every message would go to both places. Leave the fallback out.
- At the same service, the fallback needs the key of a second account. The same address with no fixed value of its own is the same place twice, which the check refuses. A fallback's field can't reuse the name of a field the visitor fills in.
- After it is sent, the visitor goes to `thanks` when the form has one, and otherwise reads "Thank you. Your message was sent." under the form. The words are `formSent` and `formFailed` in the site's words.

Tell the person to send themselves one message after the site is live, and to look in both places: it should arrive at the first only. If it arrives at both, the first service doesn't answer a script, so take the fallback out.

## What each service needs

Take these from the service's own docs when you set a form up, because they change. As read on 2026-12-27:

| Service | `endpoint` | Also |
| --- | --- | --- |
| Web3Forms | `https://api.web3forms.com/submit` | A hidden field `access_key` with the owner's key. Set `"thanks"` and `"thanksField": "redirect"`, or the visitor is sent to a page on another host, which the site's policy stops. |
| Formspree | The address its dashboard shows for the form | `"trap": "_gotcha"`. The thank-you page is set in its dashboard, on a paid plan. |
| Another service or a CRM | The `action` of the HTML form it gives out | Each hidden input it gives becomes a `hidden` field, and each field keeps the service's name. |

The whole definition for Web3Forms, with the person's key in place of `<key>`:

```json
{
  "forms": {
    "contact": {
      "endpoint": "https://api.web3forms.com/submit",
      "fields": [
        { "name": "name", "label": "Your name", "type": "text", "required": true },
        { "name": "email", "label": "Email", "type": "email", "required": true },
        { "name": "message", "label": "Message", "type": "long-text", "required": true },
        { "name": "access_key", "type": "hidden", "value": "<key>" }
      ],
      "submit": "Send message",
      "thanks": "/thanks/",
      "thanksField": "redirect"
    }
  }
}
```

If a service's form only works with its own script, it can't be this kind of form. Say so, and offer the service's own page as a link.

## Don't

- Put a form's address, or a `<form>`, in a page or a layout. A browser refuses to post anywhere the settings don't name.
- Add a challenge that loads a script from another host. The site's policy blocks it.
- Change where an existing form goes without saying so to the person first. The check's comment names it either way.
