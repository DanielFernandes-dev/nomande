import 'dart:ui';
import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import '../theme/app_theme.dart';
import '../widgets/chat_list_tile.dart';
import 'chat_detail_screen.dart';

class ChatGeralScreen extends StatefulWidget {
  const ChatGeralScreen({super.key});

  @override
  State<ChatGeralScreen> createState() => _ChatGeralScreenState();
}

class _ChatGeralScreenState extends State<ChatGeralScreen> {
  final _searchController = TextEditingController();
  final _scrollController = ScrollController();
  bool _scrolled = false;

  final _chats = const [
    ChatListItem(
      name: 'Programacao',
      preview: 'A estrutura de dados para o grafo de conhecimento deve ser...',
      time: '14:20',
      icon: Icons.terminal,
      avatarBg: AppColors.primaryContainer,
      avatarFg: AppColors.onPrimaryContainer,
    ),
    ChatListItem(
      name: 'Historia',
      preview: 'O impacto da Rota da Seda na economia global do seculo XIV...',
      time: '11:05',
      icon: Icons.history_edu,
      avatarBg: AppColors.surfaceContainerHigh,
      avatarFg: AppColors.primary,
      initials: 'HI',
    ),
    ChatListItem(
      name: 'Fate',
      preview: 'As mecanicas de Aspectos e Pontos de Destino precisam de revisao.',
      time: 'Ontem',
      icon: Icons.auto_awesome,
      avatarBg: AppColors.tertiaryContainer,
      avatarFg: AppColors.onTertiaryContainer,
    ),
    ChatListItem(
      name: 'Livros',
      preview: 'Terminei O Alquimista, achei que a jornada interior foi...',
      time: 'Ontem',
      icon: Icons.menu_book,
      avatarBg: AppColors.secondaryFixed,
      avatarFg: AppColors.onSecondaryContainer,
    ),
    ChatListItem(
      name: 'Academia',
      preview: 'Aumentar carga no levantamento terra para 80kg na proxima...',
      time: '2 dias',
      icon: Icons.fitness_center,
      avatarBg: AppColors.surfaceContainer,
      avatarFg: AppColors.onSurfaceVariant,
    ),
  ];

  @override
  void initState() {
    super.initState();
    _scrollController.addListener(() {
      final scrolled = _scrollController.offset > 10;
      if (scrolled != _scrolled) setState(() => _scrolled = scrolled);
    });
  }

  @override
  void dispose() {
    _searchController.dispose();
    _scrollController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.surface,
      appBar: PreferredSize(
        preferredSize: const Size.fromHeight(56),
        child: ClipRect(
          child: BackdropFilter(
            filter: ImageFilter.blur(
              sigmaX: _scrolled ? 12 : 0,
              sigmaY: _scrolled ? 12 : 0,
            ),
            child: Container(
              height: 56,
              padding: const EdgeInsets.symmetric(horizontal: 16),
              decoration: BoxDecoration(
                color: _scrolled
                    ? AppColors.surface.withValues(alpha: 0.8)
                    : AppColors.surfaceDim.withValues(alpha: 0.8),
                border: const Border(
                  bottom: BorderSide(color: AppColors.outlineVariant),
                ),
              ),
              child: Row(
                children: [
                  IconButton(
                    onPressed: () {},
                    icon: const Icon(Icons.menu, color: AppColors.onSurface),
                  ),
                  const SizedBox(width: 12),
                  Text(
                    'Nomade',
                    style: GoogleFonts.inter(
                      fontSize: 20,
                      fontWeight: FontWeight.w600,
                      color: AppColors.primary,
                    ),
                  ),
                  const Spacer(),
                  IconButton(
                    onPressed: () {},
                    icon: const Icon(Icons.more_vert, color: AppColors.onSurface),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
      body: ListView(
        controller: _scrollController,
        padding: const EdgeInsets.fromLTRB(16, 16, 16, 100),
        children: [
          Text(
            'Chat Geral',
            style: GoogleFonts.inter(
              fontSize: 24,
              fontWeight: FontWeight.w700,
              color: AppColors.onSurface,
              height: 32 / 24,
              letterSpacing: -0.01,
            ),
          ),
          const SizedBox(height: 16),
          Container(
            padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 8),
            decoration: const BoxDecoration(
              color: AppColors.surfaceContainerLowest,
              border: Border(
                bottom: BorderSide(color: AppColors.primary, width: 1),
              ),
            ),
            child: Row(
              children: [
                const Icon(Icons.search, color: AppColors.onSurfaceVariant, size: 20),
                const SizedBox(width: 8),
                Expanded(
                  child: TextField(
                    controller: _searchController,
                    textAlign: TextAlign.center,
                    style: GoogleFonts.inter(
                      fontSize: 14,
                      color: AppColors.onSurface,
                      height: 22 / 14,
                    ),
                    decoration: InputDecoration(
                      hintText: 'Filtrar conversas...',
                      hintStyle: GoogleFonts.inter(
                        fontSize: 14,
                        color: AppColors.outline,
                        height: 22 / 14,
                      ),
                      border: InputBorder.none,
                      enabledBorder: InputBorder.none,
                      focusedBorder: InputBorder.none,
                      isDense: true,
                      contentPadding: const EdgeInsets.symmetric(vertical: 8),
                    ),
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(height: 16),
          ...List.generate(_chats.length, (index) {
            return Padding(
              padding: const EdgeInsets.only(bottom: 8),
              child: ChatListTile(
                item: _chats[index],
                onTap: () {
                  Navigator.push(
                    context,
                    MaterialPageRoute(
                      builder: (_) => ChatDetailScreen(title: _chats[index].name),
                    ),
                  );
                },
              ),
            );
          }),
          const SizedBox(height: 32),
          Container(
            padding: const EdgeInsets.all(24),
            decoration: BoxDecoration(
              color: AppColors.surfaceContainerLow,
              borderRadius: BorderRadius.circular(8),
              border: Border.all(color: AppColors.outlineVariant),
            ),
            child: Column(
              children: [
                const Icon(Icons.inventory_2, color: AppColors.primary, size: 40),
                const SizedBox(height: 8),
                Text(
                  'FIM DO HISTORICO RECENTE',
                  style: GoogleFonts.jetBrainsMono(
                    fontSize: 12,
                    fontWeight: FontWeight.w600,
                    letterSpacing: 0.05,
                    color: AppColors.onSurfaceVariant,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
      floatingActionButton: Container(
        width: 56,
        height: 56,
        margin: const EdgeInsets.only(bottom: 16),
        decoration: BoxDecoration(
          color: AppColors.primary,
          shape: BoxShape.circle,
          border: Border.all(color: AppColors.primary, width: 2),
          boxShadow: [
            BoxShadow(
              color: Colors.black.withValues(alpha: 0.3),
              blurRadius: 12,
              offset: const Offset(0, 4),
            ),
          ],
        ),
        child: IconButton(
          onPressed: () {},
          icon: const Icon(Icons.add, color: AppColors.onPrimary, size: 24),
        ),
      ),
    );
  }
}
