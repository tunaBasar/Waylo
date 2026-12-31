package com.waylo.notificationservice.text;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * The plain text body of a notification as readable mail HTML (layout owner: 10.1). Rules, the same in every language:
 * the subject is the headline (a first sentence that repeats it is dropped), lines are a paragraph (joined with line
 * breaks), a line starting with "- " is a list item and the indented lines under it belong to that item, a line
 * "Label: https://..." is a link whose text is the label, the LAST such line of the closing link group is the main
 * action and becomes a button (a table cell, so it works in Outlook) above the other links, any other address becomes a
 * link, an order number written as a long id is shown as the site shows it (#fbc145af) and the total line is bold.
 * Everything is escaped first.
 */
public final class MailBody {
    private static final Pattern LABEL_LINK = Pattern.compile("^(.*?):\\s*(https?://\\S+)$");
    private static final Pattern URL = Pattern.compile("https?://[^\\s<]+");
    private static final Pattern UUID = Pattern.compile("\\b([0-9a-fA-F]{8})-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}\\b");
    private static final Pattern TOTAL = Pattern.compile("^(Toplam|Total):\\s.*");
    private static final String LINK_STYLE = "color:#0f766e;font-weight:600;";

    private MailBody() {}

    public static String toHtml(String body) {
        return toHtml(body, null);
    }

    public static String toHtml(String body, String subject) {
        return toHtml(body, subject, null);
    }

    /**
     * Abuse check 01.01.2027: only a URL of our own site ({@code ownOrigin}, e.g. https://waylo.com.tr) becomes a link or a
     * button; any other URL (typed by a customer or partner into a support message, group note or tour text that a mail
     * quotes) stays plain text. {@code ownOrigin} null: every URL is linked (the old behaviour, for callers without a site).
     */
    public static String toHtml(String body, String subject, String ownOrigin) {
        String previous = OWN.get();
        OWN.set(origin(ownOrigin));
        try {
            return render(body, subject);
        } finally {
            if (previous == null) OWN.remove(); else OWN.set(previous);
        }
    }

    private static final ThreadLocal<String> OWN = new ThreadLocal<>();

    /** "https://waylo.com.tr/x" -> "https://waylo.com.tr" (lower case), null when none. */
    static String origin(String url) {
        if (url == null || url.isBlank()) return null;
        Matcher m = Pattern.compile("^(https?://[^/?#\\s]+)").matcher(url.trim());
        return m.find() ? m.group(1).toLowerCase(java.util.Locale.ROOT) : null;
    }

    /** A URL that may become a link: ours, or any when no own origin is known. */
    static boolean linkable(String url) {
        String own = OWN.get();
        if (own == null) return true;
        String o = origin(url);
        return o != null && o.equals(own);
    }

    private static String render(String body, String subject) {
        StringBuilder out = new StringBuilder();
        String headline = subject == null ? "" : subject.strip();
        if (!headline.isEmpty()) {
            out.append("<h2 class=\"wl-title\" style=\"margin:0 0 16px;font-size:22px;line-height:1.3;font-weight:700;color:#111827;\">")
                    .append(esc(headline)).append("</h2>");
        }
        if (body == null || body.isBlank()) return out.length() == 0 ? "<p></p>" : out.toString();
        String[] lines = body.replace("\r", "").split("\n", -1);
        lines[0] = dropHeadline(lines[0], headline);

        // the main action: the last link line of the body, shown above the link lines next to it (blank lines between are fine)
        int button = -1, groupStart = -1;
        for (int i = lines.length - 1; i >= 0 && button < 0; i--) if (isLinkLine(lines[i])) button = i;
        if (button >= 0) {
            groupStart = button;
            for (int i = button - 1; i >= 0; i--) {
                if (lines[i].strip().isEmpty()) continue;
                if (!isLinkLine(lines[i])) break;
                groupStart = i;
            }
        }

        List<String> para = new ArrayList<>();
        List<String> items = new ArrayList<>();
        StringBuilder item = null;
        for (int i = 0; i < lines.length; i++) {
            String line = lines[i].stripTrailing();
            boolean indented = !line.isEmpty() && Character.isWhitespace(line.charAt(0));
            String text = line.strip();
            if (item != null && indented && !text.isEmpty()) { item.append("<br>").append(inline(text)); continue; }
            if (item != null && text.startsWith("- ")) { items.add(item.toString()); item = new StringBuilder(inline(text.substring(2))); continue; }
            if (item != null) { items.add(item.toString()); item = null; flushList(out, items); }
            if (text.isEmpty()) { flushPara(out, para); continue; }
            if (text.startsWith("- ")) { flushPara(out, para); item = new StringBuilder(inline(text.substring(2))); continue; }
            Matcher m = LABEL_LINK.matcher(text);
            if (m.matches() && linkable(m.group(2))) {
                flushPara(out, para);
                if (i == groupStart && button >= 0) {
                    Matcher b = LABEL_LINK.matcher(lines[button].strip());
                    if (b.matches()) out.append(button(b.group(2), b.group(1).strip()));
                }
                if (i == button) continue;
                out.append("<p style=\"margin:12px 0;\"><a href=\"").append(esc(m.group(2))).append("\" style=\"").append(LINK_STYLE).append("\">")
                        .append(esc(m.group(1).strip())).append("</a></p>");
                continue;
            }
            String html = inline(text);
            para.add(TOTAL.matcher(text).matches() ? "<strong>" + html + "</strong>" : html);
        }
        if (item != null) { items.add(item.toString()); flushList(out, items); }
        flushPara(out, para);
        return out.length() == 0 ? "<p></p>" : out.toString();
    }

    private static boolean isLinkLine(String raw) {
        if (raw.isEmpty() || Character.isWhitespace(raw.charAt(0))) return false;
        Matcher m = LABEL_LINK.matcher(raw.strip());
        return m.matches() && linkable(m.group(2));
    }

    /** "Subject. Rest" -> "Rest"; a line that is only the subject becomes empty. */
    private static String dropHeadline(String first, String headline) {
        if (headline.isEmpty() || !first.startsWith(headline)) return first;
        String rest = first.substring(headline.length());
        if (rest.isEmpty()) return "";
        if (rest.startsWith(". ") || rest.startsWith(".")) return rest.substring(1).strip();
        return first;
    }

    private static String button(String url, String label) {
        return "<table role=\"presentation\" cellpadding=\"0\" cellspacing=\"0\" border=\"0\" style=\"margin:16px 0;\"><tr>"
                + "<td align=\"center\" bgcolor=\"#0f766e\" style=\"background-color:#0f766e;border-radius:8px;\">"
                + "<a href=\"" + esc(url) + "\" style=\"display:inline-block;padding:12px 24px;font-size:15px;font-weight:700;color:#ffffff;"
                + "text-decoration:none;border-radius:8px;\">" + esc(label) + "</a></td></tr></table>";
    }

    private static void flushPara(StringBuilder out, List<String> para) {
        if (para.isEmpty()) return;
        out.append("<p style=\"margin:0 0 12px;\">").append(String.join("<br>", para)).append("</p>");
        para.clear();
    }

    private static void flushList(StringBuilder out, List<String> items) {
        if (items.isEmpty()) return;
        out.append("<ul style=\"margin:0 0 12px;padding-left:20px;\">");
        for (String i : items) out.append("<li style=\"margin:0 0 8px;\">").append(i).append("</li>");
        out.append("</ul>");
        items.clear();
    }

    /** Escaped text: addresses become links (trailing punctuation stays outside), long order ids become #12345678. */
    private static String inline(String text) {
        String e = esc(text);
        Matcher m = URL.matcher(e);
        StringBuilder sb = new StringBuilder();
        int last = 0;
        while (m.find()) {
            sb.append(shortIds(e.substring(last, m.start())));
            String url = m.group();
            String tail = "";
            while (!url.isEmpty() && ".,;)".indexOf(url.charAt(url.length() - 1)) >= 0) { tail = url.charAt(url.length() - 1) + tail; url = url.substring(0, url.length() - 1); }
            if (linkable(url)) sb.append("<a href=\"").append(url).append("\" style=\"").append(LINK_STYLE).append("\">").append(url).append("</a>").append(tail);
            else sb.append(url).append(tail); // somebody else's address: plain text, never a link in a Waylo mail
            last = m.end();
        }
        sb.append(shortIds(e.substring(last)));
        return sb.toString();
    }

    private static String shortIds(String s) {
        return UUID.matcher(s).replaceAll("#$1");
    }

    private static String esc(String s) {
        return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;");
    }
}
