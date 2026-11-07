"""DELETE RETURNING under the real migrated RLS, on a disposable local DB only."""
import unittest
import test_investment_reconciliation as base


class TransactionDeleteRls(unittest.TestCase):
    setUpClass = classmethod(base.InvestmentReconciliationTests.setUpClass.__func__)
    cleanup = classmethod(base.InvestmentReconciliationTests.cleanup.__func__)
    command = classmethod(base.InvestmentReconciliationTests.command.__func__)
    sql = classmethod(base.InvestmentReconciliationTests.sql.__func__)

    def test_real_authenticated_role_returning_and_select_policy(self):
        owner, editor = base.ACTOR, base.MEMBER
        self.sql(f"INSERT INTO public.member_permissions(user_id,resource_type,edit_mode) VALUES ('{editor}','transaction','allow');")
        ids = ['40000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000003']
        for row, creator in zip(ids, [owner, editor, owner]):
            self.sql(f"INSERT INTO public.transactions(id,transaction_type,transaction_date,month,year,created_by) VALUES ('{row}','expense','2020-01-01',1,2020,'{creator}');")
        # The other member's row is selectable, but RLS filters its DELETE.
        self.assertEqual(self.sql(base.identity(editor) + f"SELECT count(*) FROM public.transactions WHERE id='{ids[0]}';").stdout.strip(), '1')
        self.assertEqual(self.sql(base.identity(editor) + f"DELETE FROM public.transactions WHERE id='{ids[0]}' RETURNING id;").stdout.strip(), '')
        self.assertEqual(self.sql(f"SELECT count(*) FROM public.transactions WHERE id='{ids[0]}';").stdout.strip(), '1')
        self.assertEqual(self.sql(base.identity(editor) + f"DELETE FROM public.transactions WHERE id='{ids[1]}' RETURNING id;").stdout.strip(), ids[1])
        self.sql(f"UPDATE public.profiles SET role='admin' WHERE id='{owner}';")
        self.assertEqual(self.sql(base.identity(owner) + f"DELETE FROM public.transactions WHERE id='{ids[2]}' RETURNING id;").stdout.strip(), ids[2])
        # With a restrictive SELECT policy, RETURNING/WHERE cannot see a row even
        # when DELETE policy allows it; the statement deletes nothing.
        self.sql("CREATE POLICY delete_test_restrict_select ON public.transactions AS RESTRICTIVE FOR SELECT USING (false);")
        self.assertEqual(self.sql(base.identity(owner) + f"DELETE FROM public.transactions WHERE id='{ids[0]}' RETURNING id;").stdout.strip(), '')
        self.assertEqual(self.sql(f"SELECT count(*) FROM public.transactions WHERE id='{ids[0]}';").stdout.strip(), '1')


if __name__ == '__main__':
    unittest.main()
