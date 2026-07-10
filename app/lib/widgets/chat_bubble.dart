import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import '../theme/app_theme.dart';

class ChatBubble extends StatelessWidget {
  final String text;
  final String? time;
  final bool isOwn;
  final List<String> tags;

  const ChatBubble({
    super.key,
    required this.text,
    this.time,
    this.isOwn = false,
    this.tags = const [],
  });

  @override
  Widget build(BuildContext context) {
    return Align(
      alignment: isOwn ? Alignment.centerRight : Alignment.centerLeft,
      child: Container(
        constraints: BoxConstraints(
          maxWidth: MediaQuery.of(context).size.width * 0.75,
        ),
        margin: const EdgeInsets.symmetric(vertical: AppSpacing.stackSm / 2),
        padding: const EdgeInsets.all(AppSpacing.gutter),
        decoration: BoxDecoration(
          color: AppColors.surfaceContainerHigh,
          borderRadius: BorderRadius.only(
            topLeft: const Radius.circular(8),
            topRight: const Radius.circular(8),
            bottomLeft: Radius.circular(isOwn ? 8 : 2),
            bottomRight: Radius.circular(isOwn ? 2 : 8),
          ),
          border: Border.all(color: AppColors.outlineVariant),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              text,
              style: GoogleFonts.inter(
                color: AppColors.onSurface,
                fontSize: 16,
                fontWeight: FontWeight.w400,
                height: 26 / 16,
              ),
            ),
            if (tags.isNotEmpty || time != null) ...[
              const SizedBox(height: AppSpacing.stackSm),
              Row(
                children: [
                  if (time != null)
                    Text(
                      time!,
                      style: GoogleFonts.inter(
                        fontSize: 12,
                        fontWeight: FontWeight.w500,
                        color: AppColors.outline,
                        height: 16 / 12,
                      ),
                    ),
                  if (time != null && tags.isNotEmpty)
                    const SizedBox(width: AppSpacing.stackSm),
                  ...tags.map(
                    (tag) => Padding(
                      padding: const EdgeInsets.only(right: AppSpacing.stackSm),
                      child: TagChip(label: tag),
                    ),
                  ),
                ],
              ),
            ],
          ],
        ),
      ),
    );
  }
}

class TagChip extends StatelessWidget {
  final String label;

  const TagChip({super.key, required this.label});

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.stackSm,
        vertical: 2,
      ),
      decoration: BoxDecoration(
        color: AppColors.tertiaryContainer,
        borderRadius: AppRadius.fullAll,
      ),
      child: Text(
        label,
        style: GoogleFonts.inter(
          fontSize: 11,
          fontWeight: FontWeight.w600,
          color: AppColors.onTertiaryContainer,
        ),
      ),
    );
  }
}
