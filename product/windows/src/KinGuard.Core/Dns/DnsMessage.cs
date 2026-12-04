using System.Buffers.Binary;
using System.Net;
using System.Text;

namespace KinGuard.Core.Dns;

public static class DnsType
{
    public const ushort A = 1;
    public const ushort Cname = 5;
    public const ushort Aaaa = 28;
    public const ushort Https = 65;
}

public sealed record DnsQuestion(string Name, ushort Type, ushort Class);

public sealed record DnsRecord(string Name, ushort Type, ushort Class, uint Ttl, byte[] Data);

/// <summary>
/// Minimal RFC 1035 message reader/writer — just enough for a filtering forwarder: read the question,
/// read answer records (with name compression), and synthesise blocked / rewritten responses.
/// </summary>
public static class DnsMessage
{
    public const int HeaderLength = 12;
    public const byte RcodeNoError = 0, RcodeServFail = 2, RcodeNxDomain = 3, RcodeRefused = 5;

    public static ushort ReadId(ReadOnlySpan<byte> msg) => BinaryPrimitives.ReadUInt16BigEndian(msg);

    public static bool IsResponse(ReadOnlySpan<byte> msg) => (msg[2] & 0x80) != 0;

    public static byte Rcode(ReadOnlySpan<byte> msg) => (byte)(msg[3] & 0x0F);

    /// <summary>Parses the first question of a query. Returns null for malformed / non-query packets.</summary>
    public static DnsQuestion? TryReadQuestion(ReadOnlySpan<byte> msg)
    {
        try
        {
            if (msg.Length < HeaderLength) return null;
            if (IsResponse(msg)) return null;
            var qd = BinaryPrimitives.ReadUInt16BigEndian(msg[4..]);
            if (qd < 1) return null;
            var offset = HeaderLength;
            var name = ReadName(msg, ref offset);
            if (offset + 4 > msg.Length) return null;
            var type = BinaryPrimitives.ReadUInt16BigEndian(msg[offset..]);
            var cls = BinaryPrimitives.ReadUInt16BigEndian(msg[(offset + 2)..]);
            return new DnsQuestion(name, type, cls);
        }
        catch (FormatException) { return null; }
        catch (IndexOutOfRangeException) { return null; }
        catch (ArgumentOutOfRangeException) { return null; }
    }

    /// <summary>Reads all answer-section records of a response.</summary>
    public static IReadOnlyList<DnsRecord> ReadAnswers(ReadOnlySpan<byte> msg)
    {
        var list = new List<DnsRecord>();
        var qd = BinaryPrimitives.ReadUInt16BigEndian(msg[4..]);
        var an = BinaryPrimitives.ReadUInt16BigEndian(msg[6..]);
        var offset = HeaderLength;
        for (var i = 0; i < qd; i++) { ReadName(msg, ref offset); offset += 4; }
        for (var i = 0; i < an; i++)
        {
            var name = ReadName(msg, ref offset);
            var type = BinaryPrimitives.ReadUInt16BigEndian(msg[offset..]);
            var cls = BinaryPrimitives.ReadUInt16BigEndian(msg[(offset + 2)..]);
            var ttl = BinaryPrimitives.ReadUInt32BigEndian(msg[(offset + 4)..]);
            var len = BinaryPrimitives.ReadUInt16BigEndian(msg[(offset + 8)..]);
            offset += 10;
            if (offset + len > msg.Length) throw new FormatException("truncated rdata");
            list.Add(new DnsRecord(name, type, cls, ttl, msg.Slice(offset, len).ToArray()));
            offset += len;
        }
        return list;
    }

    internal static string ReadName(ReadOnlySpan<byte> msg, ref int offset)
    {
        var sb = new StringBuilder();
        var pos = offset;
        var jumped = false;
        var hops = 0;
        while (true)
        {
            if (pos >= msg.Length) throw new FormatException("name overruns message");
            var len = msg[pos];
            if ((len & 0xC0) == 0xC0)
            {
                if (pos + 1 >= msg.Length) throw new FormatException("bad pointer");
                var ptr = ((len & 0x3F) << 8) | msg[pos + 1];
                if (!jumped) offset = pos + 2;
                jumped = true;
                if (++hops > 32) throw new FormatException("pointer loop");
                pos = ptr;
                continue;
            }
            if ((len & 0xC0) != 0) throw new FormatException("unsupported label type");
            pos++;
            if (len == 0) break;
            if (pos + len > msg.Length) throw new FormatException("label overruns message");
            if (sb.Length > 0) sb.Append('.');
            sb.Append(Encoding.ASCII.GetString(msg.Slice(pos, len)));
            pos += len;
            if (sb.Length > 255) throw new FormatException("name too long");
        }
        if (!jumped) offset = pos;
        return sb.ToString();
    }

    public static void WriteName(List<byte> buf, string name)
    {
        foreach (var label in name.TrimEnd('.').Split('.', StringSplitOptions.RemoveEmptyEntries))
        {
            var bytes = Encoding.ASCII.GetBytes(label);
            if (bytes.Length > 63) throw new FormatException("label too long");
            buf.Add((byte)bytes.Length);
            buf.AddRange(bytes);
        }
        buf.Add(0);
    }

    /// <summary>Builds a query (used for upstream lookups of SafeSearch targets, and by tests).</summary>
    public static byte[] BuildQuery(ushort id, string name, ushort type, bool recursionDesired = true)
    {
        var buf = new List<byte>(64);
        AddU16(buf, id);
        AddU16(buf, (ushort)(recursionDesired ? 0x0100 : 0));
        AddU16(buf, 1); AddU16(buf, 0); AddU16(buf, 0); AddU16(buf, 0);
        WriteName(buf, name);
        AddU16(buf, type);
        AddU16(buf, 1);
        return buf.ToArray();
    }

    /// <summary>
    /// Builds a response to <paramref name="query"/> echoing its id, RD flag and first question, with the given answers.
    /// </summary>
    public static byte[] BuildResponse(ReadOnlySpan<byte> query, DnsQuestion q, byte rcode, IEnumerable<DnsRecord> answers)
    {
        var answerList = answers.ToList();
        var buf = new List<byte>(128);
        AddU16(buf, ReadId(query));
        var rd = (ushort)(query[2] & 0x01);
        // QR=1, opcode=0, AA=0, TC=0, RD=copied, RA=1, rcode
        AddU16(buf, (ushort)(0x8000 | (rd << 8) | 0x0080 | rcode));
        AddU16(buf, 1);
        AddU16(buf, (ushort)answerList.Count);
        AddU16(buf, 0);
        AddU16(buf, 0);
        WriteName(buf, q.Name);
        AddU16(buf, q.Type);
        AddU16(buf, q.Class);
        foreach (var r in answerList)
        {
            WriteName(buf, r.Name);
            AddU16(buf, r.Type);
            AddU16(buf, r.Class);
            AddU32(buf, r.Ttl);
            AddU16(buf, (ushort)r.Data.Length);
            buf.AddRange(r.Data);
        }
        return buf.ToArray();
    }

    /// <summary>
    /// Blocked answer: A → 0.0.0.0, AAAA → ::, anything else → NOERROR with no data. Unspecified
    /// addresses fail fast in browsers instead of hanging on a timeout. TTL is short so unblocking is quick.
    /// </summary>
    public static byte[] BuildBlocked(ReadOnlySpan<byte> query, DnsQuestion q, uint ttl = 30)
    {
        var answers = q.Type switch
        {
            DnsType.A => new[] { new DnsRecord(q.Name, DnsType.A, 1, ttl, IPAddress.Any.GetAddressBytes()) },
            DnsType.Aaaa => new[] { new DnsRecord(q.Name, DnsType.Aaaa, 1, ttl, IPAddress.IPv6Any.GetAddressBytes()) },
            _ => Array.Empty<DnsRecord>(),
        };
        return BuildResponse(query, q, RcodeNoError, answers);
    }

    public static byte[] BuildNxDomain(ReadOnlySpan<byte> query, DnsQuestion q) =>
        BuildResponse(query, q, RcodeNxDomain, Array.Empty<DnsRecord>());

    public static byte[] BuildServFail(ReadOnlySpan<byte> query, DnsQuestion q) =>
        BuildResponse(query, q, RcodeServFail, Array.Empty<DnsRecord>());

    /// <summary>
    /// Rewritten answer: the client's original name answered with the target's addresses (no CNAME,
    /// which some stub resolvers handle poorly when the CNAME target is out of bailiwick).
    /// </summary>
    public static byte[] BuildRewritten(ReadOnlySpan<byte> query, DnsQuestion q, IEnumerable<IPAddress> targetAddresses, uint ttl = 300)
    {
        var wantFamily = q.Type == DnsType.Aaaa ? System.Net.Sockets.AddressFamily.InterNetworkV6 : System.Net.Sockets.AddressFamily.InterNetwork;
        var answers = q.Type is DnsType.A or DnsType.Aaaa
            ? targetAddresses.Where(a => a.AddressFamily == wantFamily)
                .Select(a => new DnsRecord(q.Name, q.Type, 1, ttl, a.GetAddressBytes())).ToList()
            : new List<DnsRecord>();
        return BuildResponse(query, q, RcodeNoError, answers);
    }

    private static void AddU16(List<byte> buf, ushort v) { buf.Add((byte)(v >> 8)); buf.Add((byte)v); }

    private static void AddU32(List<byte> buf, uint v) { AddU16(buf, (ushort)(v >> 16)); AddU16(buf, (ushort)v); }
}
