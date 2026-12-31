package com.waylo.notificationservice.text;

import java.util.ArrayList;
import java.util.List;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * The plain text body of a notification as readable mail HTML (layout owner: 10.1). Rules, the same in every language:
 * lines are a paragraph (joined with line breaks), a line starting with "- " is a list item and the indented lines under
 * it belong to that item, a line "Label: https://..." becomes one link line whose text is the label (a raw address is
 * never the visible text of a call to action), any other address becomes a link. Everything is escaped first.
 */
public final class MailBody {
    private static final Pattern LABEL_LINK = Pattern.compile("^(.*?):\\s*(https?://\\S+)$");
    private static final Pattern URL = Pattern.compile("https?://[^\\s<]+");
    private static final String LINK_STYLE = "color:#0f766e;font-weight:600;";

    private MailBody() {}

    public static String toHtml(String body) {
        if (body == null || body.isBlank()) return "<p></p>";
        StringBuilder out = new StringBuilder();
        List<String> para = new ArrayList<>();
        List<String> items = new ArrayList<>();
        StringBuilder item = null;
        for (String raw : body.replace("\r", "").split("\n", -1)) {
            String line = raw.stripTrailing();
            boolean indented = !line.isEmpty() && Character.isWhitespace(line.charAt(0));
            String text = line.strip();
            if (item != null && indented && !text.isEmpty()) { item.append("<br>").append(inline(text)); continue; }
            if (item != null && text.startsWith("- ")) { items.add(item.toString()); item = new StringBuilder(inline(text.substring(2))); continue; }
            if (item != null) { items.add(item.toString()); item = null; flushList(out, items); }
            if (text.isEmpty()) { flushPara(out, para); continue; }
            if (text.startsWith("- ")) { flushPara(out, para); item = new StringBuilder(inline(text.substring(2))); continue; }
            Matcher m = LABEL_LINK.matcher(text);
            if (m.matches()) {
                flushPara(out, para);
                out.append("<p style=\"margin:12px 0;\"><a href=\"").append(esc(m.group(2))).append("\" style=\"").append(LINK_STYLE).append("\">")
                        .append(esc(m.group(1).strip())).append("</a></p>");
                continue;
            }
            para.add(inline(text));
        }
        if (item != null) { items.add(item.toString()); flushList(out, items); }
        flushPara(out, para);
        return out.length() == 0 ? "<p></p>" : out.toString();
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

    /** Escaped text with every address turned into a link (trailing punctuation stays outside). */
    private static String inline(String text) {
        String e = esc(text);
        Matcher m = URL.matcher(e);
        StringBuilder sb = new StringBuilder();
        while (m.find()) {
            String url = m.group();
            String tail = "";
            while (!url.isEmpty() && ".,;)".indexOf(url.charAt(url.length() - 1)) >= 0) { tail = url.charAt(url.length() - 1) + tail; url = url.substring(0, url.length() - 1); }
            m.appendReplacement(sb, Matcher.quoteReplacement("<a href=\"" + url + "\" style=\"" + LINK_STYLE + "\">" + url + "</a>" + tail));
        }
        m.appendTail(sb);
        return sb.toString();
    }

    private static String esc(String s) {
        return s.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("\"", "&quot;");
    }
}
