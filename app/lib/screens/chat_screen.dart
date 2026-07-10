import 'dart:ui';
import 'package:flutter/material.dart';
import 'package:google_fonts/google_fonts.dart';
import '../theme/app_theme.dart';
import '../widgets/chat_bubble.dart';

class ChatScreen extends StatefulWidget {
  final String title;

  const ChatScreen({super.key, required this.title});

  @override
  State<ChatScreen> createState() => _ChatScreenState();
}

class _ChatScreenState extends State<ChatScreen> {
  final _controller = TextEditingController();
  final _messages = <_Message>[];
  final _scrollController = ScrollController();
  bool _scrolled = false;

  @override
  void initState() {
    super.initState();
    _scrollController.addListener(() {
      final scrolled = _scrollController.offset > 10;
      if (scrolled != _scrolled) setState(() => _scrolled = scrolled);
    });
    _messages.add(
      _Message(
        text: 'Bem-vindo ao chat. Escreva suas notas aqui.',
        time: '10:00',
        isOwn: false,
        tags: ['inicio'],
      ),
    );
  }

  @override
  void dispose() {
    _controller.dispose();
    _scrollController.dispose();
    super.dispose();
  }

  void _sendMessage() {
    final text = _controller.text.trim();
    if (text.isEmpty) return;

    setState(() {
      _messages.add(
        _Message(
          text: text,
          time: TimeOfDay.now().format(context),
          isOwn: true,
        ),
      );
    });
    _controller.clear();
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
            child: AppBar(
              title: Text(widget.title),
              actions: [
                IconButton(
                  onPressed: () {},
                  icon:
                      const Icon(Icons.search, color: AppColors.onSurfaceVariant),
                ),
                IconButton(
                  onPressed: () {},
                  icon: const Icon(Icons.more_vert,
                      color: AppColors.onSurfaceVariant),
                ),
              ],
            ),
          ),
        ),
      ),
      body: Column(
        children: [
          Expanded(
            child: ListView.builder(
              controller: _scrollController,
              padding: const EdgeInsets.all(AppSpacing.gutter),
              itemCount: _messages.length,
              itemBuilder: (context, index) {
                final msg = _messages[index];
                return ChatBubble(
                  text: msg.text,
                  time: msg.time,
                  isOwn: msg.isOwn,
                  tags: msg.tags,
                );
              },
            ),
          ),
          Container(
            padding: const EdgeInsets.all(AppSpacing.gutter),
            decoration: const BoxDecoration(
              color: AppColors.surfaceContainerLow,
              border: Border(
                top: BorderSide(color: AppColors.outlineVariant),
              ),
            ),
            child: Row(
              children: [
                Expanded(
                  child: TextField(
                    controller: _controller,
                    onSubmitted: (_) => _sendMessage(),
                    decoration: const InputDecoration(
                      hintText: 'Escreva uma nota...',
                    ),
                    style: GoogleFonts.inter(
                      color: AppColors.onSurface,
                      fontSize: 16,
                    ),
                    maxLines: null,
                  ),
                ),
                const SizedBox(width: AppSpacing.stackMd),
                IconButton(
                  onPressed: _sendMessage,
                  icon: const Icon(
                    Icons.send,
                    color: AppColors.primary,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _Message {
  final String text;
  final String? time;
  final bool isOwn;
  final List<String> tags;

  const _Message({
    required this.text,
    this.time,
    this.isOwn = false,
    this.tags = const [],
  });
}
