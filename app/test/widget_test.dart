import 'package:flutter_test/flutter_test.dart';

import 'package:nomande/main.dart';

void main() {
  testWidgets('App renders', (WidgetTester tester) async {
    await tester.pumpWidget(const NomadeApp());
    expect(find.text('Nomade'), findsOneWidget);
  });
}
