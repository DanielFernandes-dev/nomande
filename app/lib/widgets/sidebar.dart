import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import '../theme/app_theme.dart';

class Sidebar extends StatelessWidget {
  final int selectedIndex;
  final ValueChanged<int> onItemSelected;
  final VoidCallback? onNewChat;

  const Sidebar({
    super.key,
    required this.selectedIndex,
    required this.onItemSelected,
    this.onNewChat,
  });

  @override
  Widget build(BuildContext context) {
    final chats = [
      _ChatItem(name: 'Programacao', icon: Icons.code),
      _ChatItem(name: 'Historia', icon: Icons.history_edu),
      _ChatItem(name: 'Fate', icon: Icons.auto_awesome),
      _ChatItem(name: 'Livros', icon: Icons.menu_book),
      _ChatItem(name: 'Academia', icon: Icons.fitness_center),
    ];

    return Container(
      width: 280,
      color: AppColors.surfaceContainerLow,
      child: Column(
        children: [
          Container(
            padding: const EdgeInsets.all(AppSpacing.gutter),
            child: Row(
              children: [
                Expanded(
                  child: Text(
                    'Nomade',
                    style: GoogleFonts.inter(
                      fontSize: 20,
                      fontWeight: FontWeight.w600,
                      color: AppColors.onSurface,
                    ),
                  ),
                ),
                IconButton(
                  onPressed: onNewChat,
                  icon: const Icon(
                    Icons.add,
                    color: AppColors.onSurfaceVariant,
                  ),
                ),
              ],
            ),
          ),
          const Divider(color: AppColors.outlineVariant),
          Expanded(
            child: ListView.builder(
              padding: const EdgeInsets.symmetric(
                horizontal: AppSpacing.stackSm,
                vertical: AppSpacing.stackSm,
              ),
              itemCount: chats.length + 1,
              itemBuilder: (context, index) {
                if (index == 0) {
                  return _SidebarItem(
                    label: 'Chat Geral',
                    icon: Icons.chat_bubble_outline,
                    isSelected: selectedIndex == 0,
                    onTap: () => onItemSelected(0),
                  );
                }
                final chat = chats[index - 1];
                return _SidebarItem(
                  label: chat.name,
                  icon: chat.icon,
                  isSelected: selectedIndex == index,
                  onTap: () => onItemSelected(index),
                );
              },
            ),
          ),
        ],
      ),
    );
  }
}

class _ChatItem {
  final String name;
  final IconData icon;

  const _ChatItem({required this.name, required this.icon});
}

class _SidebarItem extends StatelessWidget {
  final String label;
  final IconData icon;
  final bool isSelected;
  final VoidCallback onTap;

  const _SidebarItem({
    required this.label,
    required this.icon,
    required this.isSelected,
    required this.onTap,
  });

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.symmetric(
        horizontal: AppSpacing.stackSm / 2,
        vertical: 1,
      ),
      child: Material(
        color: isSelected
            ? AppColors.surfaceContainerHigh.withValues(alpha: 0.6)
            : Colors.transparent,
        borderRadius: AppRadius.mdAll,
        child: InkWell(
          onTap: onTap,
          borderRadius: AppRadius.mdAll,
          child: Padding(
            padding: const EdgeInsets.symmetric(
              horizontal: AppSpacing.stackMd,
              vertical: AppSpacing.stackSm,
            ),
            child: Row(
              children: [
                Icon(
                  icon,
                  size: 20,
                  color: isSelected
                      ? AppColors.primary
                      : AppColors.onSurfaceVariant,
                ),
                const SizedBox(width: AppSpacing.stackMd),
                Expanded(
                  child: Text(
                    label,
                    style: GoogleFonts.inter(
                      fontSize: 14,
                      fontWeight:
                          isSelected ? FontWeight.w600 : FontWeight.w400,
                      color: isSelected
                          ? AppColors.onSurface
                          : AppColors.onSurfaceVariant,
                    ),
                    overflow: TextOverflow.ellipsis,
                  ),
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}
