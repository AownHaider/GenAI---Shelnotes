library(ggplot2)

# Reported medians for model years with at least 20 listings.
year_summary <- data.frame(
  year = 2019:2026,
  listings = c(486, 633, 1055, 909, 460, 519, 710, 979),
  price_lakh = c(48.5, 56, 56.8, 55.5, 66.3, 79, 87, 92),
  features = c(14, 22, 23, 23, 25, 26, 29, 30),
  mileage_km = c(85475, 73329, 63890, 55190, 43917, 34000, 19000, 1400)
)

panel_labels <- c("Asking price\nPKR lakh", "Recorded features\nCount", "Mileage\nThousand km")
plot_data <- data.frame(
  year = rep(year_summary$year, 3),
  metric = factor(rep(panel_labels, each = nrow(year_summary)), levels = panel_labels),
  value = c(year_summary$price_lakh, year_summary$features, year_summary$mileage_km / 1000)
)

highlight <- subset(plot_data, year %in% c(2022, 2026))
highlight$label <- format(round(highlight$value, 1), trim = TRUE, drop0trailing = TRUE)

chart <- ggplot(plot_data, aes(year, value, colour = metric)) +
  geom_vline(xintercept = 2022, linetype = "dashed", colour = "#8894a2", linewidth = 0.45) +
  geom_line(linewidth = 1.05) +
  geom_point(size = 2.4) +
  geom_text(data = highlight, aes(label = label), vjust = -0.9, size = 3.5, fontface = "bold") +
  facet_wrap(vars(metric), scales = "free_y", nrow = 1) +
  scale_x_continuous(breaks = c(2019, 2022, 2026), expand = expansion(add = c(0.45, 0.55))) +
  scale_y_continuous(expand = expansion(mult = c(0.10, 0.19))) +
  scale_colour_manual(values = c("#205d91", "#236f65", "#995326")) +
  labs(
    title = "Newer model years list for more, with more features and less mileage",
    subtitle = "Median values by vehicle model year",
    x = "Model year", y = NULL,
    caption = "The dashed line marks 2022. Each panel uses its own y-axis scale."
  ) +
  theme_minimal(base_size = 13) +
  theme(
    legend.position = "none",
    panel.grid.minor = element_blank(),
    panel.grid.major.x = element_blank(),
    panel.spacing = grid::unit(1.3, "lines"),
    strip.text = element_text(face = "bold", hjust = 0, size = 12),
    plot.title = element_text(face = "bold", size = 17),
    plot.subtitle = element_text(colour = "#475569", margin = margin(b = 12)),
    plot.caption = element_text(hjust = 0, colour = "#475569", margin = margin(t = 10)),
    plot.margin = margin(18, 22, 14, 22)
  )

if (interactive()) print(chart)
ggsave("analysis/vehicle-year-medians.png", chart, width = 11.5, height = 4.5, dpi = 200, bg = "white")
